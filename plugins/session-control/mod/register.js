import { DESCRIPTION, RELOAD_IN_T3_CODE, SCHEMA, dropped, parse, planned, report } from './plan.js'

// The plan is held by Claude Code, not by this module, so a reloaded copy of the mod finds it. Every
// change is made against the version read, so of two copies only one can claim a step.
const PLAN = { plugin: 'session-control', key: 'plan' }
const NOTE = { plugin: 'session-control', key: 'note' }
// What the main conversation's requests ask for instead of the session's own: { model, id, effort } or null.
// Never set in a session that has just been opened (see takeStock). `own` is what the session itself was on
// when the agent asked for the switch.
const SWITCH = { plugin: 'session-control', key: 'switch' }

// Prompts nobody typed: any other origin counts as the user and cancels the plan.
const NOT_THE_USER = ['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'coordinator', 'observer', 'observer-activity', 'plugin']

// How long a step is followed by nothing. A message typed while the step ran starts its turn, and
// cancels the plan, in the first moments after it.
const SETTLE_MS = 300

// How long each step may take, and how long an open prompt may hold the plan up. After that the plan
// goes on without it, so the agent always gets its resume message.
const MINUTE = 60_000
const STEP_LIMIT = { rename: MINUTE, compact: 10 * MINUTE, effort: MINUTE, model: 2 * MINUTE, reload_plugins: 3 * MINUTE }
const PROMPT_LIMIT = 10 * MINUTE

let isTurnRunning = false
let isAdvancing = false
let isDue = false // something happened while the steps were being run
let heldUp = null // { id, timer } of the plan an open prompt holds up
let choice = null // { command, start } of the user's /model or /effort, until its outcome can be read
let ownEffort // the session's own, as its last turn began
let unread = null // a message the user typed over the running turn: the agent reads it at the next 'step' or 'turn'

// Without an interface of its own Claude Code runs for a program or as `claude -p`, and most of these end
// with the turn. T3 Code keeps it open between the turns. What is started from the shell in there inherits
// T3 Code's variable, and has the second one too.
const hasInterface = async ($) => (await $.session.surfaces()).length > 0
const isInT3Code = async ($) => (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 't3-code' && !(await $.env.get('CLAUDE_CODE_CHILD_SESSION'))

const reason = (error) => String(error?.message ?? error).slice(0, 500)

// Replaces the plan with what `edit` makes of it; `edit` answers undefined to leave it. Returns the
// plan that was replaced, or null.
async function change($, edit) {
  for (;;) {
    const { value, version } = await $.state.get(PLAN)
    if (!value) return null
    const next = edit(value)
    if (next === undefined) return null
    if ((await $.state.set(PLAN, next, { ifVersion: version })).isSet) return value
  }
}

async function drop($, why) {
  const plan = await change($, () => null)
  if (plan) await tell($, dropped(plan, why))
}

// Adds to what the agent reads with the next prompt.
async function tell($, text) {
  const { value } = await $.state.get(NOTE)
  await $.state.set(NOTE, value ? `${value}\n\n${text}` : text)
}

async function takeNote($) {
  const { value } = await $.state.get(NOTE)
  if (value) await $.state.set(NOTE, null)
  return value
}

// What a command told the model that it did, for one that answers with no text of its own. Looks at the
// messages from `start` on.
async function printed($, command, start = -8) {
  const texts = (await $.session.messages()).slice(start).map((message) => message.text ?? '')
  const at = texts.findLastIndex((text) => text.includes(`<command-name>/${command}</command-name>`))
  const output = at < 0 ? undefined : texts.slice(at).join('\n').match(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/)
  return output?.[1]
}

// Runs one command and returns what it said; empty when it said nothing to the model.
async function run($, command, args) {
  const { text } = await $.command.run({ command, args })
  const said = (text || (await printed($, command)) || '').trim().slice(0, 500)
  if (said.startsWith(`/${command} isn't available`)) throw new Error(said)
  return said
}

// Changes what the requests ask for, and the line under the prompt that says so.
async function hold($, more) {
  const next = { ...(await $.state.get(SWITCH)).value, ...more }
  const held = next.model || next.effort ? next : null
  await $.state.set(SWITCH, held)
  $.ui.status(held ? `${named(held)} for this session, asked for by the agent` : undefined)
}

const named = ({ id, effort }) => [id && `model ${id}`, effort && `effort ${effort}`].filter(Boolean).join(', ')

const GIVEN_UP = { model: undefined, id: undefined, effort: undefined }

// The state is new in a new process, and after /resume and /branch. The conversation may still say that it
// was switched, so the agent is told that this is over.
async function takeStock($) {
  if ((await $.state.get(SWITCH)).version > 0) return
  await $.state.set(SWITCH, null)
  const isSwitched = (await $.session.messages()).some(({ text }) => /Session control:[^]*^- (model|effort): now /m.test(text ?? ''))
  if (isSwitched) await tell($, 'A switch of model or effort that you made earlier in this conversation is over: it does not outlast the Claude Code process, /resume or /branch. Your system prompt names the model in use now.')
}

// Ends the part of the switch that the user has just chosen themselves.
async function endFor($, part) {
  const { value } = await $.state.get(SWITCH)
  if (!value?.[part]) return
  await hold($, part === 'model' ? { model: undefined, id: undefined } : { effort: undefined })
  await tell($, `The user has chosen the ${part} of this session. Your switch to ${part === 'model' ? value.id : value.effort} is over.`)
}

// Ends the switch of the effort when the user has set one: with /effort, or in the list of /model with the
// arrow keys. A dialog that was closed says neither. What it says arrives a moment after the command.
async function readChoice($) {
  if (!choice) return
  const said = await printed($, choice.command, choice.start)
  if (said === undefined) return
  choice = null
  if (/^(Set effort level|Effort level set) |with `?\w+`? effort/.test(said)) await endFor($, 'effort')
}

// Without an interface no event tells that the user has chosen a model or an effort, but the session's own
// is another one then. T3 Code sets both in one choice, so that ends all of the switch.
async function noticeChoice($, { own }, { index, effort }) {
  if (!own || (await hasInterface($))) return
  const model = await $.session.model()
  // A skill can set the effort of later requests, so only the first one of a turn counts.
  const isEffortNew = index === 0 && own.effort !== undefined && own.effort !== effort
  if (own.model === model && !isEffortNew) return
  await hold($, GIVEN_UP)
  await tell($, `The session's own model or effort is another one now, which the user chooses. Your switch is over, and your requests use the session's own: ${model}${effort ? `, effort ${effort}` : ''}.`)
}

// The same between the turn that made the plan and its steps. An effort shows only with the next request.
async function refuseOverChoice($, { own }) {
  const model = await $.session.model()
  if (own && own.model !== model && !(await hasInterface($))) throw new Error(`the user has just chosen ${model}`)
}

// One small request shows that the model exists, is allowed and answers, before the conversation depends on it.
async function setModel($, plan) {
  await refuseOverChoice($, plan)
  let answer
  try {
    answer = await $.model.complete({ model: plan.model, prompt: 'Reply with: ok', maxTokens: 16 })
  } catch (error) {
    throw new Error(reason(error).replace(/^.*\$\.model\.complete: /, ''))
  }
  if (answer.reason === 'api-error') throw new Error(`${plan.model} does not answer (${answer.error}${answer.status ? `, HTTP ${answer.status}` : ''})`)
  if (answer.reason === 'aborted') throw new Error('the check of the model was cut short')
  const { value: now } = await $.state.get(PLAN)
  if (now?.id !== plan.id || now.doing !== 'model') throw new Error('it was cancelled')
  await refuseOverChoice($, plan)
  const [id, own] = [answer.model ?? plan.model, await $.session.model()]
  if (id === own) {
    await hold($, { model: undefined, id: undefined, own: plan.own })
    return `model: the session's own again, ${own}`
  }
  await hold($, { model: plan.model, id, own: plan.own })
  return `model: now ${id} for your requests. /model and your system prompt still name ${own}`
}

async function setEffort($, { effort, own }) {
  await refuseOverChoice($, { own })
  if (await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')) throw new Error('the user has fixed it with CLAUDE_CODE_EFFORT_LEVEL')
  await hold($, { effort, own })
  return `effort: now ${effort} for your requests, as far as the model and the user's limits allow`
}

// The session's own model has answered where the switch got no answer, so the switch is over: the
// session must stay able to answer. The agent is told in the running turn, if that goes on.
async function giveUpSwitch($, held, isTurnOver) {
  await hold($, GIVEN_UP)
  const { tokens } = (await $.session.usage()).context
  const text = `Your switch to ${named(held)} is over: a request got no answer that way. The model may be unavailable, or this conversation${tokens ? `, ${tokens} tokens,` : ''} may be too long for it. Your requests use the session's own model again, and its own effort from the next turn at the latest.`
  if (isTurnOver) return tell($, text)
  $.prompt.submit({ text, wait: false }).then(({ drop }) => (drop ? tell($, text) : undefined), () => tell($, text))
}

async function compact($, instructions) {
  if (!(await hasInterface($))) {
    // $.session.compact refuses here, the command does not.
    const said = await run($, 'compact', instructions)
    if (!said.startsWith('Compacted')) throw new Error(said || 'Claude Code did not confirm it')
    return 'compact: done'
  }
  const { skip, tokensBefore, tokensAfter } = await $.session.compact({ instructions })
  if (skip) throw new Error(skip)
  return tokensBefore && tokensAfter ? `compact: ${tokensBefore} to ${tokensAfter} tokens` : 'compact: done'
}

async function perform($, step, plan) {
  if (step === 'rename') {
    await run($, 'rename', plan.rename)
    return `rename: ${plan.rename}`
  }
  // Without --force it skips a reload that costs the prompt cache.
  if (step === 'reload_plugins') return `reload_plugins: ${(await run($, 'reload-plugins', '--force')) || 'done'}`
  if (step === 'model') return setModel($, plan)
  if (step === 'effort') return setEffort($, plan)
  return compact($, plan.compact)
}

// Fails when the work takes too long. Work that has started cannot be stopped, but the plan goes on. Time
// in which a turn runs does not count: a command waits for its end.
async function within($, ms, work) {
  let isOver = false
  const limit = async () => {
    for (let left = ms; left > 0 && !isOver; ) {
      await $.clock.sleep(1000)
      if (!isTurnRunning) left -= 1000
    }
    if (isOver) return
    throw new Error(`it did not finish in ${ms / MINUTE} min`)
  }
  try {
    return await Promise.race([work, limit()])
  } finally {
    isOver = true
  }
}

// Tells the agent how the plan went. The plan is gone from the state by now, so this happens once.
async function finish($, plan, why) {
  const outcome = report(plan, why)
  if (!plan.resume) {
    if (plan.hasFailed || plan.todo.length) await tell($, `The session-control plan did not go as planned:\n${outcome}`)
    return
  }
  let refusal
  try {
    refusal = (await $.prompt.submit({ text: `Session control:\n${outcome}\n\nYour own message for this moment:\n${plan.resume}` })).drop
  } catch (error) {
    refusal = reason(error)
  }
  if (refusal) await tell($, `The session-control resume message was not sent (${refusal}).\n${outcome}\n- the message was: ${plan.resume}`)
}

// A prompt or dialog, a subagent's included, is the user's to answer: while one is open no step runs. When
// it stays open too long, the plan ends without the steps that are left.
async function isHeldUp($, plan) {
  if ((await $.session.info()).state?.status !== 'waiting') {
    heldUp?.timer.cancel()
    heldUp = null
    return false
  }
  if (heldUp?.id !== plan.id) {
    heldUp?.timer.cancel()
    heldUp = { id: plan.id, timer: $.clock.after(PROMPT_LIMIT, () => giveUp($, plan.id)) }
  }
  return true
}

async function giveUp($, id) {
  heldUp = null
  const plan = await change($, (p) => (p.id === id && p.isReady && !p.doing ? null : undefined))
  if (plan) await finish($, plan, `a prompt has been open for ${PROMPT_LIMIT / MINUTE} min and nobody answered it`)
}

// Runs the next step. Returns whether there may be another one to run now.
async function next($) {
  const { value: plan } = await $.state.get(PLAN)
  if (!plan?.isReady || plan.doing || isTurnRunning) return false
  if (await isHeldUp($, plan)) return false
  const isSame = (current) => current.id === plan.id
  const [step] = plan.todo
  if (step === undefined) {
    if (await change($, (p) => (isSame(p) && !p.doing ? null : undefined))) await finish($, plan)
    return false
  }
  if (!(await change($, (p) => (isSame(p) && !p.doing ? { ...p, doing: step } : undefined)))) return true
  const isMine = (current) => isSame(current) && current.doing === step
  let line
  let hasFailed = plan.hasFailed
  try {
    line = await within($, STEP_LIMIT[step], perform($, step, plan))
  } catch (error) {
    // Compaction alone refuses to start while a turn runs; that turn's end tries it again.
    if (step === 'compact' && /a turn is running/.test(reason(error))) {
      await change($, (p) => (isMine(p) ? { ...p, doing: null } : undefined))
      return false
    }
    line = `${step} failed: ${reason(error)}`
    hasFailed = true
  }
  const isRecorded = await change($, (p) => (isMine(p) ? { ...p, doing: null, todo: p.todo.slice(1), done: [...p.done, line], hasFailed } : undefined))
  await $.clock.sleep(SETTLE_MS)
  return !!isRecorded
}

async function advance($) {
  isDue = true
  if (isAdvancing) return
  isAdvancing = true
  try {
    while (isDue) {
      isDue = false
      while (await next($));
    }
  } finally {
    isAdvancing = false
  }
}

// In a fresh copy after a reload. The reload is this mod's own step or somebody else's: a step of the
// old copy that was under way is never run again.
async function takeOver($) {
  await change($, (p) => {
    if (!p.isReady || !p.doing) return undefined
    const line = p.doing === 'reload_plugins' ? 'reload_plugins: done' : `${p.doing}: result unknown, the plugin was reloaded while it ran`
    return { ...p, doing: null, todo: p.todo.slice(1), done: [...p.done, line], hasFailed: p.hasFailed || p.doing !== 'reload_plugins' }
  })
  await advance($)
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'after_turn',
      title: 'Session control',
      description: DESCRIPTION,
      inputSchema: SCHEMA,
      searchHint: 'compact, rename, switch model or effort, reload plugins of this session itself',
      whenToUse: 'To compact, rename or switch the model or effort of your own session, or reload its plugins, after this turn.',
    })
    if ((await $.state.get(SWITCH)).value) await hold($, {}) // a reload took the line under the prompt away
    $.clock.after(0, () => takeOver($))
    return next(e)
  })

  // Only the main conversation has the tool: a subagent is not offered it, and a call of its own is refused.
  on('tool.offer', { tool: 'mcp__session-control__after_turn' }, ($, e, next) => (e.agentId === undefined ? next(e) : { isOffered: false }))

  // At tool.run the user's permission rules have already allowed the call.
  on('tool.run', { tool: 'mcp__session-control__after_turn' }, async ($, e) => {
    const { tool, tool_use_id: id, agentId, requestMeta, ...args } = e
    if (agentId !== undefined) return { deny: 'Only the main conversation can use this tool, not a subagent.' }
    const isOpen = await hasInterface($)
    const isT3 = !isOpen && (await isInT3Code($))
    if (!isOpen && !isT3) return { deny: 'Nothing is planned: this is a run without an interface (claude -p or a program), which can end with this turn.' }
    if (unread) return { deny: 'Nothing is planned: the user has just sent a message that you have not read yet. Read it first, then decide again.' }
    const { plan, error: refusal } = parse(args, await $.env.get('SELF_SWITCH_NEEDS_APPROVAL'))
    const error = refusal ?? (isT3 && plan.todo.includes('reload_plugins') ? RELOAD_IN_T3_CODE : undefined)
    const { value: old } = await $.state.get(PLAN)
    if (error) return { deny: old ? `${error} The plan you made before still stands.` : error }
    if (old?.doing) return { deny: `Nothing is planned: the ${old.doing} step of the plan before is still running.` }
    await $.state.set(PLAN, { id, ...plan, own: { model: await $.session.model(), effort: ownEffort } })
    return { result: planned(plan, !!old, isT3) }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnRunning = true
      unread = null
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    if (unread === 'step') unread = null
    await readChoice($)
    // A request for another model than the session's: Claude Code fell back to it, or a skill asks for it.
    const isOwn = e.model === (await $.session.model())
    const { value: before } = await $.state.get(SWITCH)
    if (before && isOwn) await noticeChoice($, before, e)
    if (isOwn && e.index === 0) ownEffort = e.effort
    const { value: held } = await $.state.get(SWITCH)
    if (!held || !isOwn) return yield* next(e)
    const { model = e.model, effort = e.effort } = held
    const stream = next({ ...e, model, effort })
    let early = [] // what came before the first piece of an answer; null after that
    for (;;) {
      const { done, value } = await stream.next()
      if (!done) {
        if (early && value.kind === 'engine') early.push(value)
        else {
          if (early) yield* early
          early = null
          yield value
        }
        continue
      }
      if (early && value.stopReason === null) break // no answer at all
      if (early) yield* early
      if (value.stopReason === 'model_context_window_exceeded') await giveUpSwitch($, held, value.toolUses.length === 0)
      return value
    }
    const own = yield* next(e)
    if (own.stopReason !== null) await giveUpSwitch($, held, own.toolUses.length === 0)
    return own
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) return result
    isTurnRunning = false
    if (e.reason === 'answer') await change($, (p) => (p.isReady ? undefined : { ...p, isReady: true }))
    else await drop($, e.reason === 'aborted' ? 'the user stopped the turn' : `the turn ended with: ${e.reason}`)
    $.clock.after(0, () => advance($)) // not from the hook: Claude Code waits for it before it goes idle
    return result
  })

  // Tells when a prompt that held the plan up has been answered.
  on('session.state', ($, e, next) => {
    if (e.status !== 'waiting') $.clock.after(0, () => advance($))
    return next(e)
  })

  on('session.stop', async ($, e, next) => {
    await drop($, 'the user stopped the session')
    return next(e)
  })

  on('command.run', async ($, e, next) => {
    if (!NOT_THE_USER.includes(e.origin.kind)) await drop($, `the user ran /${e.command} first`)
    if (!['effort', 'model'].includes(e.command)) return next(e)
    choice = { command: e.command, start: (await $.session.messages()).length }
    const result = await next(e)
    $.clock.after(SETTLE_MS, () => readChoice($))
    return result
  })

  // Every way to choose a model comes through here: /model, its list and /config.
  on('config.set', { key: 'model' }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined) await endFor($, 'model')
    return result
  })

  // /clear, /resume and /branch go on in another session, and only this one was switched.
  on('session.end', async ($, e, next) => {
    if ((await $.state.get(SWITCH)).value) await hold($, GIVEN_UP)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (!NOT_THE_USER.includes(e.origin.kind)) {
      if (e.turnId !== undefined) unread = e.wait ? 'turn' : 'step'
      await drop($, 'the user sent a message first')
    }
    await takeStock($)
    const note = await takeNote($)
    return next(note ? { ...e, context: [...(e.context ?? []), note] } : e)
  })
}

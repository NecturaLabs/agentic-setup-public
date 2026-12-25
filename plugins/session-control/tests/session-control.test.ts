import { expect, mock, test } from 'claude-code/testing'

const TOOL = 'mcp__session-control__after_turn'
const PLAN = { rename: 'atlas', compact: 'keep the plan', model: 'haiku', effort: 'high', reload_plugins: true, resume: 'do step 4' }
const OWN = 'claude-opus-4-8'

// What the stub answers a request with; `chunks` instead of a text: an answer that breaks off after them.
// A test cannot make the chunks of kind `engine` that come before an answer.
type Answer = { stopReason?: string | null; chunks?: object[]; isTool?: boolean }

type Host = {
  env?: Record<string, string>
  surfaces?: string[]
  // What each model does with a request of the conversation, and with the small one that checks it.
  answers?: Record<string, Answer>
  checks?: Record<string, object | string> // a text: the reason of a refusal
  onCheck?: (world: any) => Promise<unknown>
  messages?: string[] // of a conversation that is resumed
  hangs?: string // a command that never comes back
  refusesReload?: boolean // as in a session that is driven from elsewhere
  compacts?: string // what /compact prints; nothing by itself
  onCompact?: () => { skip: string } | { deny: string } | undefined
  duringCompact?: () => Promise<unknown>
  drops?: boolean // refuses messages of plugins
  held?: object // the plan an earlier copy of the mod left behind
  switched?: object // and the switch
  hasRival?: boolean // that copy is still there and claims the first step just before this one
}

// Claude Code as the mod sees it: what it ran and which model each request went to, in order.
async function session($: any, on: any, host: Host = {}) {
  const clock = mock.clock(on)
  const ran: string[] = []
  const world = {
    ran, clock, state: 'idle', own: OWN, ownEffort: 'medium' as string | undefined, requests: [] as string[], checked: [] as string[], status: undefined as string | undefined,
    says: '', // what the next command of the user prints
    env: { ...host.env } as Record<string, string | undefined>, printed: [...(host.messages ?? [])], answers: { ...host.answers } as Record<string, Answer>,
  }
  const print = (command: string, text: string) =>
    world.printed.push(`<command-name>/${command}</command-name>`, `<local-command-stdout>${text}</local-command-stdout>`)
  if (host.held || host.switched) {
    const state: Record<string, { value: any; version: number }> = { ...(host.held && { plan: { value: host.held, version: 1 } }), ...(host.switched && { switch: { value: host.switched, version: 1 } }) }
    on('state.get', ($: any, e: any) => ({ value: state[e.key] ?? { value: undefined, version: 0 } }))
    on('state.set', ($: any, e: any) => {
      if (host.hasRival && state.plan.version === 1) state.plan = { value: { ...state.plan.value, doing: 'rename' }, version: 2 }
      const version = state[e.key]?.version ?? 0
      if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
      state[e.key] = { value: e.value, version: version + 1 }
      return { value: { isSet: true, version: version + 1 } }
    })
  }
  on('env.get', ($: any, e: any) => ({ value: world.env[e.name] }))
  // Claude Code picks the model of `/model` and of its menu here.
  on('config.set', ($: any, e: any) => {
    if (e.value === 'refused') return { deny: 'not offered' }
    world.own = e.value
    return { value: e.value }
  })
  on('model.complete', async ($: any, e: any) => {
    world.checked.push(e.model)
    await host.onCheck?.(world)
    const check = host.checks?.[e.model]
    if (typeof check === 'string') return { deny: check }
    const model = ({ haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' } as Record<string, string>)[e.model] ?? e.model
    return { value: { model, usage: {}, ...(check ?? { isAnswered: true, text: 'ok' }) } }
  })
  on('ui.status', ($: any, e: any) => ((world.status = e.text), { value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 250000, window: 1000000 }, rateLimits: [] } }))
  on('turn.step', async function* ($: any, e: any) {
    world.requests.push(`${e.model} ${e.effort}`)
    const { stopReason = 'end_turn', chunks, isTool } = world.answers[e.model] ?? {}
    yield* (chunks ?? [{ kind: 'text', index: 0, text: `from ${e.model}` }]) as any
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: isTool ? [{ name: 'Bash', input: {} }] : [], stopReason, usage: null }
  })
  on('session.start', () => ({ cwd: '/work' }))
  on('turn.start', ($: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.state', ($: any, e: any) => ({ status: e.status }))
  on('session.end', ($: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.stop', ($: any, e: any) => ({ isTurnRunning: e.isTurnRunning }))
  on('tool.offer', () => ({ isOffered: true }))
  on('tool.register', () => ({ value: { tool: TOOL } }))
  on('session.surfaces', () => ({ value: host.surfaces ?? ['terminal'] }))
  on('session.info', () => ({ value: { state: { status: world.state } } }))
  on('session.model', () => ({ value: world.own }))
  on('session.messages', () => ({ value: world.printed.map((text) => ({ role: 'user', text, toolUses: [] })) }))
  on('command.run', async ($: any, e: any) => {
    if (e.origin?.kind !== 'plugin') {
      if (world.says) print(e.command, world.says)
      return {}
    }
    ran.push(`/${e.command} ${e.args}`.trim())
    if (e.command === host.hangs) return new Promise(() => {})
    if (e.command === 'compact') print('compact', host.compacts ?? 'Compacted ')
    if (host.refusesReload && e.command === 'reload-plugins') return { text: "/reload-plugins isn't available over a remote connection in this session." }
    return e.command === 'reload-plugins' ? { text: 'Reloaded: 1 plugin' } : {}
  })
  on('session.compact', async ($: any, e: any) => {
    ran.push(`compact: ${e.instructions}`)
    await host.duringCompact?.()
    return host.onCompact?.() ?? { messages: [{ role: 'user', text: 'summary', toolUses: [] }], tokensBefore: 90000, tokensAfter: 3000 }
  })
  on('prompt.submit', ($: any, e: any) => {
    if (host.drops && e.origin?.kind === 'plugin') return { drop: 'not now' }
    ran.push(e.origin?.kind === 'plugin' ? `resume: ${e.text}` : `user: ${[e.text, ...(e.context ?? [])].join('\n')}`)
    return { text: e.text }
  })
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  await clock.settle()
  return world
}

const call = ($: any, args: object) => $.tool.run({ tool: TOOL, tool_use_id: 'u1', ...args })
const turn = ($: any, turnId = 't1') => $.turn.start({ text: 'go', turnId })
const end = ($: any, reason = 'answer', turnId = 't1') =>
  $.turn.complete({ turnId, reason, answer: '', durationMs: 0, isAborted: reason === 'aborted' })
const says = ($: any, text: string, more: object = {}) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...more })

// What reached the session: commands, compactions and the resume message.
const commands = (world: any): string[] => world.ran.filter((line: string) => /^(\/|compact|resume)/.test(line))

// One request of a conversation, as Claude Code sends it: on its own model and effort. Answers with the text shown.
async function request($: any, world: any, more: object = {}) {
  const stream = $.turn.step({ turnId: 't1', index: 0, model: world.own, effort: world.ownEffort, messageCount: 1, ...more })
  for (let text = ''; ; ) {
    const { done, value } = await stream.next()
    if (done) return text
    if (value.kind === 'text') text += value.text
  }
}

// Runs a plan that switches, to its end.
async function switched($: any, world: any, args: object = { model: 'haiku', effort: 'high' }) {
  await turn($, 't0')
  await call($, { ...args, resume: 'go on' })
  await end($, 'answer', 't0')
  await rest(world)
  return commands(world).at(-1)!
}

const byUser = async ($: any, world: any, command: string, args: string, says: string, model?: string) => {
  world.says = says
  if (model) await $.config.set({ key: 'model', value: model })
  await $.command.run({ command, args, origin: { kind: 'composer' } })
  await rest(world)
}

async function rest(world: any) {
  await world.clock.advance(5000)
  await world.clock.settle()
}

test('runs every step once, in order, after the turn, then resumes', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  const answer = await call($, PLAN)
  expect(answer.result).toContain('rename, compact, effort, model, reload_plugins, resume')
  expect(answer.result).not.toContain('T3')
  await rest(world)
  expect(world.ran).toEqual([])
  await end($)
  await rest(world)
  const steps = commands(world)
  expect(steps.slice(0, 3)).toEqual(['/rename atlas', 'compact: keep the plan', '/reload-plugins --force'])
  expect(steps).toHaveLength(4)
  expect(steps[3]).toContain('effort: now high')
  expect(steps[3]).toContain('model: now claude-haiku-5-5')
  expect(steps[3]).toContain('do step 4')
  await turn($, 't2')
  await end($, 'answer', 't2')
  await rest(world)
  expect(commands(world)).toHaveLength(4)
})

test('waits while a prompt is open, and goes on once it is answered', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, PLAN)
  world.state = 'waiting'
  await end($)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await rest(world)
  expect(world.ran).toEqual([])
  world.state = 'idle'
  await $.session.state({ status: 'idle' })
  await rest(world)
  expect(commands(world)).toHaveLength(4)
})

test('a message from the user cancels the plan, and says so', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, PLAN)
  await says($, 'do something else', { turnId: 't1' })
  await end($)
  await rest(world)
  expect(commands(world)).toEqual([])
  expect(world.ran[0]).toContain('dropped because the user sent a message first')
  expect(world.ran[0]).toContain('not run: rename, compact, effort, model, reload_plugins')
  await says($, 'and this')
  expect(world.ran[1]).toBe('user: and this')
})

test('a message sent while a step runs cancels the steps after it', async ($: any, on: any) => {
  const world = await session($, on, { duringCompact: () => says($, 'stop') })
  await turn($)
  await call($, PLAN)
  await end($)
  await rest(world)
  expect(commands(world)).toEqual(['/rename atlas', 'compact: keep the plan'])
})

test('a notification does not cancel the plan, but the turn it starts is waited out', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, PLAN)
  world.state = 'waiting'
  await end($)
  await rest(world)
  await says($, 'a task finished', { origin: { kind: 'task-notification' } })
  await turn($, 't2')
  world.state = 'busy'
  await $.session.state({ status: 'busy' })
  await rest(world)
  expect(commands(world)).toEqual([])
  await end($, 'answer', 't2')
  await rest(world)
  expect(commands(world)).toHaveLength(4)
})

for (const [name, why, act] of [
  ['an interrupted turn', 'the user stopped the turn', ($: any) => end($, 'aborted')],
  ['a turn that failed', 'the turn ended with: error', ($: any) => end($, 'error')],
  ['a stop', 'the user stopped the session', async ($: any) => (await $.session.stop({ isTurnRunning: true }), end($))],
  ['a command of the user', 'the user ran /cost first', async ($: any) => (await $.command.run({ command: 'cost', args: '', origin: { kind: 'composer' } }), end($))],
] as const) {
  test(`${name} cancels the plan`, async ($: any, on: any) => {
    const world = await session($, on)
    await turn($)
    await call($, PLAN)
    await act($)
    await rest(world)
    expect(commands(world)).toEqual([])
    await says($, 'next')
    expect(world.ran.at(-1)).toContain(`plan was dropped because ${why}`)
  })
}

test('refuses a plan made before the agent has read what the user just sent', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await says($, 'wait', { turnId: 't1' })
  expect((await call($, PLAN)).deny).toContain('not read yet')
  await end($)
  await rest(world)
  expect(commands(world)).toEqual([])
})

test('only the main conversation has the tool', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  expect((await $.tool.offer({ tool: TOOL, for: 'list', provider: { plugin: 'session-control', tier: 'user' }, agentId: 'a1' })).isOffered).toBe(false)
  expect((await $.tool.offer({ tool: TOOL, for: 'list', provider: { plugin: 'session-control', tier: 'user' } })).isOffered).toBe(true)
  expect((await call($, { ...PLAN, agentId: 'a1' })).deny).toContain('Only the main conversation')
  await end($)
  await rest(world)
  expect(commands(world)).toEqual([])
})

test("a subagent's turn neither starts nor cancels the plan", async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, PLAN)
  await $.turn.complete({ turnId: 's1', agentId: 'a1', reason: 'aborted', answer: '', durationMs: 0, isAborted: true })
  await rest(world)
  expect(commands(world)).toEqual([])
  await end($)
  await rest(world)
  expect(commands(world)).toHaveLength(4)
})

test('refuses a run without an interface', async ($: any, on: any) => {
  await session($, on, { surfaces: [] })
  await turn($)
  expect((await call($, PLAN)).deny).toContain('without an interface')
})

// T3 Code drives Claude Code without an interface and keeps it open between the turns.
const T3 = { surfaces: [], env: { CLAUDE_CODE_ENTRYPOINT: 't3-code' } }

test('refuses a run without an interface that was started from the shell of T3 Code', async ($: any, on: any) => {
  await session($, on, { surfaces: [], env: { ...T3.env, CLAUDE_CODE_CHILD_SESSION: '1' } })
  await turn($)
  expect((await call($, PLAN)).deny).toContain('without an interface')
})

test('in T3 Code it runs every step but the reload', async ($: any, on: any) => {
  const world = await session($, on, T3)
  await turn($)
  const { reload_plugins, ...rests } = PLAN
  const { result } = await call($, rests)
  expect(result).toContain('rename, compact, effort, model, resume')
  expect(result).toContain('t3_thread_update')
  await end($)
  await rest(world)
  const steps = commands(world)
  expect(steps.slice(0, 2)).toEqual(['/rename atlas', '/compact keep the plan'])
  expect(steps).toHaveLength(3)
  for (const line of ['- compact: done', '- effort: now high', '- model: now claude-haiku-5-5', 'do step 4']) expect(steps[2]).toContain(line)
  await request($, world)
  expect(world.requests).toEqual(['haiku high'])
})

test('in T3 Code it plans no reload, says how it is done, and keeps the plan before', async ($: any, on: any) => {
  const world = await session($, on, T3)
  await turn($)
  await call($, { rename: 'atlas' })
  const { deny } = await call($, PLAN)
  for (const words of ['t3_thread_send', '/reload-plugins --force', 'T3CODE_THREAD_ID', 'The plan you made before still stands.']) expect(deny).toContain(words)
  await end($)
  await rest(world)
  expect(commands(world)).toEqual(['/rename atlas'])
})

test('a reload that Claude Code does not allow has failed', async ($: any, on: any) => {
  const world = await session($, on, { refusesReload: true })
  expect(await switched($, world, { reload_plugins: true })).toContain("reload_plugins failed: /reload-plugins isn't available")
})

test('in T3 Code a compaction that Claude Code does not confirm has failed', async ($: any, on: any) => {
  const world = await session($, on, { ...T3, compacts: 'Not enough messages to compact.' })
  expect(await switched($, world, { compact: 'x' })).toContain('compact failed: Not enough messages to compact.')
})

for (const [name, own, effort, next] of [
  ['a model', 'claude-sonnet-5-6', 'medium', 'claude-sonnet-5-6 medium'],
  ['an effort', OWN, 'low', `${OWN} low`],
  ['both', 'claude-sonnet-5-6', 'low', 'claude-sonnet-5-6 low'],
  ['nothing', OWN, 'medium', 'haiku high'],
] as const) {
  test(`the user chooses ${name} in T3 Code, which no event tells`, async ($: any, on: any) => {
    const world = await session($, on, T3)
    await request($, world)
    await switched($, world)
    await request($, world)
    Object.assign(world, { own, ownEffort: effort })
    await request($, world)
    await request($, world, { index: 1 })
    expect(world.requests).toEqual([`${OWN} medium`, 'haiku high', next, next])
    await says($, 'next')
    expect(world.ran.at(-1)!.includes('is another one now')).toBe(name !== 'nothing')
  })
}

for (const [name, isHeld, args, chosen, next, told] of [
  ['a model, over a switch that holds', true, { effort: 'high' }, { own: 'claude-sonnet-5-6' }, 'claude-sonnet-5-6 medium', 'effort failed: the user has just chosen claude-sonnet-5-6'],
  ['a model, over the first switch', false, { model: 'haiku' }, { own: 'claude-sonnet-5-6' }, 'claude-sonnet-5-6 medium', 'model failed: the user has just chosen claude-sonnet-5-6'],
  ['an effort', false, { model: 'haiku' }, { ownEffort: 'low' }, `${OWN} low`, 'model: now'],
] as const) {
  test(`the user chooses ${name}, in T3 Code while the turn of the plan runs`, async ($: any, on: any) => {
    const world = await session($, on, T3)
    if (isHeld) await switched($, world, { model: 'haiku' })
    await turn($)
    await request($, world)
    await call($, { ...args, resume: 'go on' })
    Object.assign(world, chosen)
    await end($)
    await rest(world)
    expect(commands(world).at(-1)).toContain(told)
    await request($, world, { turnId: 't2' })
    expect(world.requests.at(-1)).toBe(next)
  })
}

test('refuses bad input through the tool, and a model the user wants to be asked about', async ($: any, on: any) => {
  const world = await session($, on, { env: { SELF_SWITCH_NEEDS_APPROVAL: 'opus' } })
  await turn($)
  expect((await call($, { ...PLAN, rename: 'a\n/clear' })).deny).toContain('rename')
  expect((await call($, { ...PLAN, command: 'clear' })).deny).toContain('"command"')
  expect((await call($, { ...PLAN, model: 'opus' })).deny).toContain('user_approved')
  await end($)
  await rest(world)
  expect(commands(world)).toEqual([])
  await turn($, 't2')
  expect((await call($, { ...PLAN, model: 'opus', user_approved: true })).result).toContain('model')
})

for (const [name, args, sent, status] of [
  ['a name', { model: 'haiku' }, 'haiku medium', 'model claude-haiku-5-5'],
  ['an id', { model: 'claude-opus-4-7' }, 'claude-opus-4-7 medium', 'model claude-opus-4-7'],
  ['the effort alone', { effort: 'max' }, `${OWN} max`, 'effort max'],
  ['both', { model: 'sonnet[1m]', effort: 'low' }, 'sonnet[1m] low', 'model sonnet[1m], effort low'],
  ['both, after a compaction', { compact: 'x', model: 'haiku', effort: 'low' }, 'haiku low', 'model claude-haiku-5-5, effort low'],
] as const) {
  test(`switches ${name}: every request asks for it, and nothing else is changed`, async ($: any, on: any) => {
    const world = await session($, on)
    expect(await request($, world)).toBe(`from ${OWN}`)
    const told = await switched($, world, args)
    expect(told).not.toContain('failed')
    expect(await request($, world)).toBe(`from ${sent.split(' ')[0]}`)
    await request($, world, { index: 1 })
    expect(world.requests).toEqual([`${OWN} medium`, sent, sent])
    expect(world.status).toBe(`${status} for this session, asked for by the agent`)
    expect([world.own, commands(world).filter((line) => line.startsWith('/'))]).toEqual([OWN, []])
  })
}

test('a second switch adds to the first, and the own model ends it', async ($: any, on: any) => {
  const world = await session($, on)
  await switched($, world, { model: 'haiku' })
  await switched($, world, { effort: 'low' })
  await request($, world)
  expect(await switched($, world, { model: OWN })).toContain("model: the session's own again")
  await request($, world)
  expect(world.requests).toEqual(['haiku low', `${OWN} low`])
  expect(world.status).toBe('effort low for this session, asked for by the agent')
})

for (const [name, check, why] of [
  ['the organization does not allow', 'model "haiku" is not in the allowlist', 'not in the allowlist'],
  ['nobody knows', { isAnswered: false, reason: 'api-error', status: 404, error: 'model_not_found' }, 'haiku does not answer (model_not_found, HTTP 404)'],
  ['is overloaded', { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded' }, 'HTTP 529'],
  ['is out of reach', { isAnswered: false, reason: 'api-error', status: null, error: 'unknown' }, 'haiku does not answer (unknown)'],
] as const) {
  test(`a model that ${name} is not switched to`, async ($: any, on: any) => {
    const world = await session($, on, { checks: { haiku: check } })
    const told = await switched($, world)
    expect(told).toContain('model failed: ')
    expect(told).toContain(why)
    expect(told).toContain('effort: now high')
    await request($, world)
    expect(world.requests).toEqual([`${OWN} high`])
  })
}

test('a model that answers the check with no text will do', async ($: any, on: any) => {
  const world = await session($, on, { checks: { haiku: { isAnswered: false, reason: 'empty-reply' } } })
  expect(await switched($, world)).toContain('model: now')
})

test('the effort that the user fixed for Claude Code stays', async ($: any, on: any) => {
  const world = await session($, on, { env: { CLAUDE_CODE_EFFORT_LEVEL: 'low' } })
  expect(await switched($, world, { effort: 'max' })).toContain('effort failed: the user has fixed it')
  await request($, world)
  expect(world.requests).toEqual([`${OWN} medium`])
})

test('a user who chooses a model while the new one is checked keeps it', async ($: any, on: any) => {
  const world = await session($, on, {
    onCheck: async () => {
      await $.config.set({ key: 'model', value: 'claude-sonnet-5-6' })
      await $.command.run({ command: 'model', args: 'sonnet', origin: { kind: 'composer' } })
    },
  })
  await turn($)
  await call($, { model: 'haiku', resume: 'go on' })
  await end($)
  await rest(world)
  await request($, world)
  expect(world.requests).toEqual(['claude-sonnet-5-6 medium'])
  expect(world.status).toBe(undefined)
})

test("requests of subagents, and for a model that is not the session's, stay as they are", async ($: any, on: any) => {
  const world = await session($, on)
  await switched($, world)
  await request($, world, { agentId: 'a1' })
  await request($, world, { model: 'claude-fallback-1' })
  expect(world.requests).toEqual([`${OWN} medium`, 'claude-fallback-1 medium'])
})

const [MODEL, EFFORT] = ['model claude-haiku-5-5', 'effort high']
for (const [name, command, printed, model, next, status] of [
  ['a model', 'model', 'Set model to Sonnet 5.6', 'claude-sonnet-5-6', 'claude-sonnet-5-6 high', EFFORT],
  ['a model in /config', 'config', 'Set model to Sonnet 5.6', 'claude-sonnet-5-6', 'claude-sonnet-5-6 high', EFFORT],
  ['the model it is on already', 'model', 'Set model to Opus 4.8', OWN, `${OWN} high`, EFFORT],
  ['a model and an effort', 'model', 'Set model to `Sonnet 5.6` for this session with `low` effort', 'claude-sonnet-5-6', 'claude-sonnet-5-6 medium', ''],
  ['an effort', 'effort', 'Set effort level to low (this session only): Quick', '', 'haiku medium', MODEL],
  ['the automatic effort', 'effort', 'Effort level set to auto', '', 'haiku medium', MODEL],
  ['nothing, closing the list of models', 'model', 'Kept model as Opus 4.8', '', 'haiku high', `${MODEL}, ${EFFORT}`],
  ['nothing, closing the slider', 'effort', 'Cancelled', '', 'haiku high', `${MODEL}, ${EFFORT}`],
  ['a model that is refused', 'model', 'Not available', 'refused', 'haiku high', `${MODEL}, ${EFFORT}`],
] as const) {
  test(`the user chooses ${name}`, async ($: any, on: any) => {
    const world = await session($, on)
    await switched($, world)
    await byUser($, world, command, '', printed, model)
    await request($, world)
    expect(world.requests).toEqual([next])
    expect(world.status).toBe(status ? `${status} for this session, asked for by the agent` : undefined)
    await says($, 'next')
    expect(world.ran.at(-1)!.includes('The user has chosen the')).toBe(next !== 'haiku high')
  })
}

test('an effort the user set before the switch does not end it, one that is reported late does', async ($: any, on: any) => {
  const world = await session($, on)
  await byUser($, world, 'effort', 'low', 'Set effort level to low')
  await switched($, world)
  await byUser($, world, 'effort', '', '')
  await request($, world)
  world.printed.push('<command-name>/effort</command-name>', '<local-command-stdout>Set effort level to low</local-command-stdout>')
  await request($, world)
  expect(world.requests).toEqual(['haiku high', 'haiku medium'])
})

const BROKEN: Answer = { stopReason: null, chunks: [] }

test('a request that gets no answer is answered by the own model, and the switch ends', async ($: any, on: any) => {
  const world = await session($, on, { answers: { haiku: BROKEN } })
  await switched($, world)
  expect(await request($, world)).toBe(`from ${OWN}`)
  await request($, world, { index: 1 })
  expect(world.requests).toEqual(['haiku high', `${OWN} medium`, `${OWN} medium`])
  expect(world.status).toBe(undefined)
  await says($, 'next')
  expect(world.ran.at(-1)).toContain('Your switch to model claude-haiku-5-5, effort high is over')
  expect(world.ran.at(-1)).toContain('its own effort from the next turn')
  expect(world.ran.at(-1)).toContain('250000 tokens')
})

test('in a turn that goes on, the agent is told at once', async ($: any, on: any) => {
  const world = await session($, on, { answers: { haiku: BROKEN, [OWN]: { isTool: true, stopReason: 'tool_use' } } })
  await switched($, world)
  await request($, world)
  await rest(world)
  expect(commands(world).at(-1)).toContain('is over: a request got no answer')
  await says($, 'next')
  expect(world.ran.at(-1)).toBe('user: next')
})

test('while no model answers, the switch stays', async ($: any, on: any) => {
  const world = await session($, on, { answers: { haiku: BROKEN, [OWN]: BROKEN } })
  await switched($, world)
  await request($, world)
  world.answers = {}
  await request($, world)
  expect(world.requests).toEqual(['haiku high', `${OWN} medium`, 'haiku high'])
})

test('an answer that breaks off is not asked for again', async ($: any, on: any) => {
  const world = await session($, on, { answers: { haiku: { stopReason: null, chunks: [{ kind: 'text', index: 0, text: 'half' }] } } })
  await switched($, world)
  expect(await request($, world)).toBe('half')
  expect(world.requests).toEqual(['haiku high'])
})

test('a conversation that has reached the end of the window goes back to the own model', async ($: any, on: any) => {
  const world = await session($, on, { answers: { haiku: { stopReason: 'model_context_window_exceeded' } } })
  await switched($, world)
  expect(await request($, world)).toBe('from haiku')
  await request($, world)
  expect(world.requests).toEqual(['haiku high', `${OWN} medium`])
})

test('a reload keeps the switch and shows it again', async ($: any, on: any) => {
  const world = await session($, on, { switched: { model: 'haiku', id: 'claude-haiku-5-5' } })
  expect(world.status).toBe('model claude-haiku-5-5 for this session, asked for by the agent')
  await request($, world)
  expect(world.requests).toEqual(['haiku medium'])
  await says($, 'next')
  expect(world.ran.at(-1)).toBe('user: next')
})

test('/clear, /resume and /branch end the switch', async ($: any, on: any) => {
  const world = await session($, on)
  await switched($, world)
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  await request($, world)
  expect([world.requests, world.status]).toEqual([[`${OWN} medium`], undefined])
})

for (const [name, text, isTold] of [
  ['was switched', 'The session-control plugin sent a message:\nSession control:\n- compact: done\n- model: now claude-haiku-5-5 for your requests', true],
  ['was not', 'Session control:\n- model failed: haiku does not answer', false],
] as const) {
  test(`the agent of a resumed conversation that ${name}`, async ($: any, on: any) => {
    const world = await session($, on, { messages: ['hello', text] })
    await says($, 'one')
    await says($, 'two')
    expect(world.ran.map((line) => line.includes('earlier in this conversation is over'))).toEqual([isTold, false])
  })
}

test('a step that never ends does not hold up the rest', async ($: any, on: any) => {
  const world = await session($, on, { hangs: 'rename' })
  await turn($)
  await call($, { rename: 'atlas', effort: 'high', resume: 'go on' })
  await end($)
  for (let i = 0; i < 40; i++) await rest(world)
  expect(commands(world).at(-1)).toContain('rename failed: it did not finish in 1 min')
  expect(commands(world).at(-1)).toContain('effort: now high')
  expect(commands(world).at(-1)).toContain('go on')
})

test('a model whose check never ends is given up, also when it answers late', async ($: any, on: any) => {
  let answer = () => {}
  const world = await session($, on, { onCheck: () => new Promise<void>((resolve) => (answer = resolve)) })
  await turn($)
  await call($, { model: 'haiku', resume: 'go on' })
  await end($)
  for (let i = 0; i < 40; i++) await rest(world)
  expect(commands(world).at(-1)).toContain('model failed: it did not finish in 2 min')
  answer()
  await rest(world)
  await request($, world)
  expect(world.requests).toEqual([`${OWN} medium`])
})

test('a prompt nobody answers ends the plan, not the session', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, PLAN)
  world.state = 'waiting'
  await end($)
  for (let i = 0; i < 119; i++) await rest(world)
  expect(commands(world)).toEqual([])
  for (let i = 0; i < 3; i++) await rest(world)
  expect(commands(world)).toHaveLength(1)
  expect(commands(world)[0]).toContain('not run: rename, compact, effort, model, reload_plugins, because a prompt has been open for 10 min')
  expect(commands(world)[0]).toContain('do step 4')
})

test('a step that fails is reported and the others still run', async ($: any, on: any) => {
  const world = await session($, on, { onCompact: () => ({ skip: 'a hook said no' }) })
  await turn($)
  await call($, PLAN)
  await end($)
  await rest(world)
  expect(commands(world)).toHaveLength(4)
  expect(commands(world)[3]).toContain('compact failed: a hook said no')
  expect(commands(world)[3]).toContain('model: now claude-haiku-5-5')
})

test('a rename alone needs no resume message and starts no turn', async ($: any, on: any) => {
  const world = await session($, on)
  await turn($)
  await call($, { rename: 'atlas' })
  await end($)
  await rest(world)
  expect(commands(world)).toEqual(['/rename atlas'])
})

const HELD = { id: 'u1', resume: 'do step 4', isReady: true, done: ['rename: atlas'] }

test('a fresh copy after the reload sends the resume message, and nothing twice', async ($: any, on: any) => {
  const world = await session($, on, { held: { ...HELD, todo: ['reload_plugins'], doing: 'reload_plugins' } })
  await rest(world)
  expect(commands(world)).toHaveLength(1)
  expect(commands(world)[0]).toContain('- reload_plugins: done')
  expect(commands(world)[0]).toContain('do step 4')
})

test('a step cut short by a reload is reported, never run again', async ($: any, on: any) => {
  const world = await session($, on, { held: { ...HELD, compact: 'x', effort: 'high', todo: ['compact', 'effort'], doing: 'compact' } })
  await rest(world)
  expect(commands(world)).toHaveLength(1)
  expect(commands(world)[0]).toContain('compact: result unknown')
  expect(commands(world)[0]).toContain('effort: now high')
})

test('a fresh copy in the middle of the turn waits for its end', async ($: any, on: any) => {
  const world = await session($, on, { held: { ...HELD, isReady: false, rename: 'atlas', todo: ['rename'], doing: null, done: [] } })
  await rest(world)
  expect(commands(world)).toEqual([])
  await end($)
  await rest(world)
  expect(commands(world)).toHaveLength(2)
})

test('of two copies, one runs a step', async ($: any, on: any) => {
  const world = await session($, on, { hasRival: true, held: { ...HELD, rename: 'atlas', todo: ['rename'], doing: null, done: [] } })
  await rest(world)
  expect(commands(world)).toEqual([])
})

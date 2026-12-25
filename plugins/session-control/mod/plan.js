// What the tool accepts and what the agent is told. No Claude Code calls here.

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
export const STEPS = ['rename', 'compact', 'effort', 'model', 'reload_plugins'] // the order they run in
export const MAX_NAME = 64
export const MAX_TEXT = 8000

const FIELDS = [...STEPS, 'resume', 'user_approved']
const MODEL = /^(?:haiku|(?:opus|sonnet|fable|claude(?:-[a-z0-9]+)+)(?:\[1m\])?)$/
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/ // all but tab and newline

export const DESCRIPTION = `Compact, rename or switch this session yourself, once your current turn has ended. In T3 Code the answer names the tools to do it with instead. Give any of the steps; they run in this order: rename, compact, effort, model, reload_plugins. Then \`resume\` is sent to you as the next message.

- Call it once, last, then end the turn. A second call replaces the plan. A message from the user, or an interruption, cancels it, and you are told.
- \`resume\` is the only thing that wakes you afterwards. Say where the work stands and the exact next step. It is required for everything but a rename alone.
- A changed model or effort makes the next request read the whole conversation again without the prompt cache. Nobody is asked about that cost, so weigh it yourself: in a long conversation, give \`compact\` in the same call and little is left to read.
- A step that fails does not stop the others, and \`resume\` says what became of each.
- A model or effort holds for your own requests in this session, until the user chooses another, /clear, /resume or the end of Claude Code. \`/model\`, your system prompt, $CLAUDE_EFFORT and subagents that inherit the model stay on the session's own. To go back, name the session's own model.
- If the model gives no answer later, for example because the conversation is too long for it, the session's own takes over and you are told.`

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    rename: { type: 'string', maxLength: MAX_NAME, description: 'New name of the session: letters, digits, spaces and . _ -' },
    compact: { type: 'string', maxLength: MAX_TEXT, description: 'Compact the conversation; the text says what the summary must keep' },
    model: { type: 'string', description: 'opus, sonnet, haiku, fable or a claude-* model id; all but haiku take a [1m] at the end' },
    effort: { type: 'string', enum: EFFORTS },
    reload_plugins: { type: 'boolean', description: 'Reload the plugins, to use one that was just installed or updated' },
    resume: { type: 'string', maxLength: MAX_TEXT, description: 'The message you get when the steps are done' },
    user_approved: { type: 'boolean', description: 'True only after the user agreed to this model, where the tool asked for that' },
  },
}

function text(value, field) {
  if (typeof value !== 'string' || !value.trim()) return `${field} must be a text that is not empty`
  if (value.length > MAX_TEXT) return `${field} is longer than ${MAX_TEXT} characters`
  if (CONTROL.test(value)) return `${field} holds control characters`
  return null
}

// The words of a name with a space around each, so that one name is found in another only as whole words.
const words = (name) => ` ${(name.replace('[1m]', '').toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')} `

// The family, such as "fable", or the id that the user wants to be asked about.
export function needsApproval(model, list) {
  const families = String(list ?? '').split(',').map((f) => f.trim().toLowerCase())
  return families.find((family) => words(family).trim() && words(model).includes(words(family))) ?? null
}

// Returns { plan } or { error }. `args` holds the tool's arguments alone.
export function parse(args, approvalList) {
  const refuse = (why) => ({ error: `This call plans nothing: ${why}.` })
  const unknown = Object.keys(args).find((key) => !FIELDS.includes(key))
  if (unknown !== undefined) return refuse(`${JSON.stringify(unknown.slice(0, 40))} is not one of ${FIELDS.join(', ')}`)
  const { rename, compact, model, effort, reload_plugins: reload, resume, user_approved: approved } = args
  if (reload !== undefined && typeof reload !== 'boolean') return refuse('reload_plugins must be true or false')
  if (approved !== undefined && typeof approved !== 'boolean') return refuse('user_approved must be true or false')
  if (rename !== undefined && !(typeof rename === 'string' && rename.length <= MAX_NAME && NAME.test(rename))) {
    return refuse(`rename must be one line of at most ${MAX_NAME} letters, digits, spaces and . _ -, starting with a letter or digit`)
  }
  if (compact !== undefined && text(compact, 'compact')) return refuse(text(compact, 'compact'))
  if (model !== undefined && !(typeof model === 'string' && model.length <= 100 && MODEL.test(model))) {
    return refuse('model must be opus, sonnet, haiku, fable or a claude-* id; all but haiku take a [1m] at the end')
  }
  if (effort !== undefined && !EFFORTS.includes(effort)) return refuse(`effort must be one of ${EFFORTS.join(', ')}`)
  const todo = STEPS.filter((step) => (step === 'reload_plugins' ? reload === true : args[step] !== undefined))
  if (todo.length === 0) return refuse(`it names none of ${STEPS.join(', ')}`)
  if (resume !== undefined && text(resume, 'resume')) return refuse(text(resume, 'resume'))
  if (resume === undefined && todo.some((step) => step !== 'rename')) return refuse('resume is missing, so nothing would wake you afterwards')
  const family = model !== undefined && needsApproval(model, approvalList)
  if (family && approved !== true) {
    return refuse(`the user wants to be asked before a switch to ${family}. Ask, and call again with user_approved: true only after they agree`)
  }
  return { plan: { rename, compact, model, effort, resume, isReady: false, todo, doing: null, done: [] } }
}

export function planned(plan, replaced) {
  const steps = [...plan.todo, ...(plan.resume ? ['resume'] : [])].join(', ')
  const lines = [`Planned for the end of this turn: ${steps}. End the turn now.`]
  if (replaced) lines.unshift('This replaces the plan you made before.')
  if (plan.compact === undefined && (plan.model !== undefined || plan.effort !== undefined)) {
    lines.push(
      'Without `compact`, the next request reads this whole conversation again without the prompt cache, which is slow and costly when it is long. To avoid that, call again now with `compact` as well.',
    )
  }
  return lines.join('\n')
}

// What the agent does instead in T3 Code. Its own tools and queue show each step in the thread, and nothing the user
// types there cancels them; what a plugin does between two turns stays unseen there.
export function inT3Code({ rename, compact, model, effort, resume, todo }, threadId) {
  const send = `t3_thread_send, with the threadId "${threadId}" and mode "queue"`
  const wanted = [model && `the model ${model}`, effort && `the effort ${effort}`].filter(Boolean).join(' and ')
  const change = `t3_thread_configure (without arguments it tells your thread's modelSelection; give that back, again without a threadId, with ${wanted}; orchestrator_capabilities lists the full model ids)`
  const steps = []
  if (rename !== undefined) steps.push(`t3_thread_update without a threadId, with action "rename" and the title "${rename}"`)
  if (wanted && compact === undefined) steps.push(change)
  if (compact !== undefined) steps.push(`${send}: "/compact " and then the text you gave as compact`)
  if (todo.includes('reload_plugins')) steps.push(`${send}: "/reload-plugins --force"`)
  if (resume !== undefined && wanted && compact !== undefined) {
    steps.push(
      `${send}: a message that tells you to switch first, with ${change}, then to call ${send}: ${JSON.stringify(resume)}, and to end that turn. Write all of that into the message, as the compaction may drop it from your context. A switch before the compaction would read the whole conversation again without the prompt cache`,
    )
  } else if (resume !== undefined) steps.push(`${send}: your resume message`)
  return `Accepted. In T3 Code you carry this out yourself, with T3 Code's own tools, so that the thread shows each step. Nothing happens until you do. This session's own thread is ${threadId}, from its $T3CODE_THREAD_ID; a thread that is named as the sender of a message is another one. Make these calls now, in this order (load the tools with ToolSearch), then end the turn:\n${steps.map((step, i) => `${i + 1}. ${step}.`).join('\n')}`
}

export function report(plan, why) {
  const lines = plan.done.map((line) => `- ${line}`)
  if (plan.todo.length) lines.push(`- not run: ${plan.todo.join(', ')}, because ${why}`)
  return lines.join('\n')
}

export function dropped(plan, why) {
  const lines = [`The session-control plan was dropped because ${why}.`]
  if (plan.done.length) lines.push(...plan.done.map((line) => `- done: ${line}`))
  if (plan.doing) lines.push(`- was running: ${plan.doing}`)
  const rest = plan.todo.filter((step) => step !== plan.doing)
  if (rest.length) lines.push(`- not run: ${rest.join(', ')}`)
  if (plan.resume) lines.push(`- resume message not sent: ${plan.resume}`)
  return lines.join('\n')
}

#!/usr/bin/env bash
# Asserts what setup/opencode/plugins/session-control.js promises, against a stand-in for OpenCode's plugin API:
# the steps run in one order once the turn has ended, a compaction's real outcome is reported, what the user does
# first cancels the rest, and calls it must not serve are refused.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}

command -v node >/dev/null || { echo 'FAIL  node is needed to load the plugin'; exit 1; }
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills opencode-session-control.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT
cp "$REPO_ROOT/setup/opencode/plugins/session-control.js" "$SANDBOX/plugin.mjs" # .mjs: an older node reads .js as CommonJS

cat > "$SANDBOX/check.mjs" <<'JS'
import plugin from './plugin.mjs'

delete process.env.SELF_SWITCH_NEEDS_APPROVAL
let [passed, failed] = [0, 0]
const check = (name, ok) => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
}

const MODELS = [
  { providerID: 'p', id: 'a', variants: [{ id: 'low' }, { id: 'high' }] },
  { providerID: 'p', id: 'b/c', variants: [{ id: 'high' }] },
  { providerID: 'p', id: 'astra-1', variants: [] },
]

// One session, `s`. `summary` is how its compaction ends; `throws` names the calls that fail.
// `during` holds what happens while a call is under way, before its answer.
async function open({ summary = { status: 'completed' }, throws = [], parentID, during = {} } = {}) {
  const [hooks, sent, messages] = [{}, [], [{ type: 'user', id: 'm0' }, { type: 'assistant', id: 'm1' }]]
  const session = { id: 's', parentID }
  let emit
  let tool
  const call = (name) => async ({ sessionID, ...rest }) => {
    sent.push([name, rest])
    await during[name]?.({ hooks, session })
    if (throws.includes(name)) throw new Error(`no ${name} today`)
    if (name === 'compact') messages.push({ type: 'compaction', ...summary })
  }
  await plugin.setup({
    tool: { transform: async (edit) => edit({ add: (info) => (tool = info) }) },
    model: { list: async () => (await during.list?.({ hooks, session }), { data: MODELS }) },
    event: {
      subscribe: async function* ({ types }) {
        for (;;) {
          const event = await new Promise((resolve) => (emit = resolve))
          if (types.includes(event.type)) yield event
        }
      },
    },
    session: {
      hook: async (name, run) => (hooks[name] = run),
      get: async () => session,
      context: async () => messages,
      ...Object.fromEntries(['update', 'compact', 'switchModel', 'synthetic'].map((name) => [name, call(name)])),
    },
  })
  hooks.context({ sessionID: 's', model: { providerID: 'p', id: 'a', variant: 'low' } })
  const idle = async () => {
    for (let before = -1; before !== sent.filter(([name]) => name === 'compact').length; ) {
      before = sent.filter(([name]) => name === 'compact').length
      await hooks['experimental.idle']({ sessionID: 's', background: [] })
    }
  }
  const step = () => {
    const event = { sessionID: 's', messages: [] }
    hooks['experimental.step'](event)
    return event.messages.map(({ text }) => text).join('\n')
  }
  const event = async (type) => (emit({ type, data: { sessionID: 's' } }), new Promise((resolve) => setTimeout(resolve, 5)))
  return { hooks, sent, idle, step, messages, event, run: (args) => tool.execute(args, { sessionID: 's', messageID: 'm1' }).then((r) => r.content, (e) => `ERROR ${e.message}`) }
}
const steps = ({ sent }) => sent.map(([name]) => name).join()
const resume = ({ sent }) => sent.find(([name]) => name === 'synthetic')?.[1].text ?? ''

{
  const s = await open()
  const text = await s.run({ resume: 'step 5', effort: 'high', model: 'p/b/c', compact: 'the checklist', rename: 'atlas ui' })
  check('plans, and does nothing before the turn ends', text.startsWith('Planned') && !text.includes('prompt cache') && steps(s) === '')
  await s.hooks['experimental.idle']({ sessionID: 's', background: [] })
  check('renames, then compacts, and waits for that', steps(s) === 'update,compact')
  const event = { sessionID: 's', system: [] }
  s.hooks.compaction(event)
  check('tells the summary what to keep', event.system[0]?.text.includes('the checklist'))
  await s.hooks['experimental.idle']({ sessionID: 's', background: [] })
  check('then switches and resumes', steps(s) === 'update,compact,switchModel,synthetic')
  check('switches to the model and effort asked for', JSON.stringify(s.sent[2][1]) === '{"model":{"providerID":"p","id":"b/c","variant":"high"}}')
  check('reports every step', resume(s).includes('- rename: atlas ui\n- compact: done\n- model: now p/b/c, effort high') && resume(s).endsWith('step 5'))
  await s.idle()
  check('runs once', s.sent.length === 4)
  const other = { sessionID: 's', system: [] }
  s.hooks.compaction(other)
  check('leaves later compactions alone', other.system.length === 0)
}
{
  const s = await open({ summary: { status: 'failed', error: { message: 'too long' } }, throws: ['update', 'switchModel'] })
  await s.run({ rename: 'atlas', compact: 'x', effort: 'high', resume: 'go on' })
  await s.idle()
  check('a failed step does not stop the others', resume(s).includes('- rename failed: no update today\n- compact failed: too long\n- model failed: no switchModel today'))
}
{
  const s = await open({ throws: ['compact'] })
  await s.run({ compact: 'x', resume: 'go on' })
  await s.idle()
  check('a compaction that is refused does not end the plan', resume(s).includes('compact failed: no compact today'))
}
{
  const s = await open()
  await s.run({ rename: 'atlas', compact: 'x', model: 'p/b/c', resume: 'go on' })
  s.hooks.prompt({ sessionID: 's' })
  await s.idle()
  check("a user's message cancels the plan", steps(s) === '')
  check('and the agent is told, once', s.step().includes('the user sent a message first') && s.step() === '')
}
{
  const s = await open()
  await s.run({ rename: 'atlas', compact: 'x', model: 'p/b/c', resume: 'go on' })
  await s.hooks['experimental.idle']({ sessionID: 's', background: [] })
  s.hooks.prompt({ sessionID: 's' })
  await s.idle()
  check('a message during the compaction cancels the rest', steps(s) === 'update,compact')
  check('and the agent is told what was done', /- rename: atlas\n- was under way: compact\nNothing else/.test(s.step()))
}
{
  const s = await open()
  await s.run({ rename: 'first' })
  check('a second call replaces the plan', (await s.run({ rename: 'second' })).startsWith('This replaces'))
  await s.idle()
  check('and only it runs, with no message when none was given', JSON.stringify(s.sent) === '[["update",{"title":"second"}]]')
}
for (const [type, why] of [['interrupted', 'was interrupted'], ['failed', 'failed']]) {
  const s = await open()
  await s.run({ compact: 'old', model: 'p/b/c', resume: 'go on' })
  await s.event(`session.execution.${type}`)
  await s.idle() // a background job wakes the session, with no message from the user
  check(`a turn that ${type === 'failed' ? 'fails' : 'is interrupted'} cancels the plan, a later wake-up too`, steps(s) === '' && s.step().includes(why))
}
{
  const s = await open()
  await s.run({ compact: 'old', resume: 'go on' })
  await s.hooks['experimental.idle']({ sessionID: 's', background: [] })
  await s.event('session.execution.interrupted')
  const later = { sessionID: 's', system: [] }
  s.hooks.compaction(later)
  await s.idle()
  check('so does an interrupted compaction', steps(s) === 'compact' && later.system.length === 0)
}
for (const [name, expected] of [['update', 'update'], ['switchModel', 'update,compact,switchModel']]) {
  const s = await open({ during: { [name]: ({ hooks }) => hooks.prompt({ sessionID: 's' }) } })
  await s.run({ rename: 'atlas', compact: 'x', model: 'p/b/c', resume: 'go on' })
  await s.idle()
  check(`a message during ${name} stops what follows`, steps(s) === expected && s.step().includes(`was under way: ${name === 'update' ? 'rename' : 'model'}`))
}
{
  const s = await open()
  await s.run({ compact: 'x', resume: 'go on' })
  s.messages.push({ type: 'user', id: 'm2' }, { type: 'assistant', id: 'm3' })
  await s.idle()
  check('a message that was waiting before the call cancels the plan', steps(s) === '' && s.step().includes('the user sent a message first'))
}
{
  const s = await open()
  await s.run({ rename: 'first' })
  check('a refused second call says that the plan stands', (await s.run({ rename: '/clear' })).endsWith('The plan you made before still stands.'))
  await s.idle()
  check('and it does', steps(s) === 'update' && !(await s.run({ rename: '/clear' })).includes('still stands'))
}
{
  const s = await open({ during: { compact: ({ session }) => (session.model = { providerID: 'p', id: 'b/c', variant: 'high' }) } })
  await s.run({ compact: 'x', effort: 'high', resume: 'go on' })
  await s.idle()
  check("the user's own choice of model stays", steps(s) === 'compact,synthetic' && resume(s).includes('left alone, because the user chose p/b/c, effort high'))
}
{
  const s = await open()
  check('says what a switch alone costs', (await s.run({ model: 'p/b/c', resume: 'x' })).includes('prompt cache'))
  await s.idle()
  check('drops an effort the new model does not have', s.sent[0][1].model.variant === undefined)
}
{
  const s = await open()
  const refuses = async (name, args, why) => {
    const text = await s.run(args)
    check(`refuses ${name}`, text.startsWith('ERROR This call plans nothing') && text.includes(why))
  }
  await refuses('no action', {}, 'names none')
  await refuses('a resume alone', { resume: 'x' }, 'names none')
  for (const args of [{ compact: 'x' }, { model: 'p/a' }, { effort: 'high' }]) await refuses(`${Object.keys(args)[0]} without a resume`, args, 'resume is missing')
  await refuses('an action that is not on the list', { command: 'clear' }, '"command"')
  for (const name of ['', '/clear', '-x', 'a\n/clear', 'a;b', '$(x)', 'a'.repeat(65), 7]) await refuses(`the name ${JSON.stringify(name).slice(0, 12)}`, { rename: name }, 'rename')
  for (const bad of ['', ' \n', 'x'.repeat(8001), 'a\u001b[2J', 1]) await refuses(`the text ${JSON.stringify(bad).slice(0, 12)}`, { compact: bad, resume: 'x' }, 'compact')
  await refuses('an unknown model', { model: 'p/z', resume: 'x' }, 'there is no model p/z')
  await refuses('an effort the model lacks', { model: 'p/b/c', effort: 'low', resume: 'x' }, 'only the efforts high')
  await refuses('an effort where there is no choice', { model: 'p/astra-1', effort: 'low', resume: 'x' }, 'no choice of effort')
  process.env.SELF_SWITCH_NEEDS_APPROVAL = ' Astra'
  await refuses('a model the user wants to be asked about', { model: 'p/astra-1', resume: 'x' }, 'wants to be asked')
  process.env.SELF_SWITCH_NEEDS_APPROVAL = 'x,p/astra-1'
  await refuses('one listed with its whole name', { model: 'p/astra-1', resume: 'x' }, 'wants to be asked')
  check('nothing ran', steps(s) === '')
  check('accepts it once the user agreed', (await s.run({ model: 'p/astra-1', user_approved: true, resume: 'x' })).startsWith('Planned'))
  const child = await open({ parentID: 'main' })
  check('refuses a subagent', (await child.run({ rename: 'atlas' })).includes('not a subagent'))
}

console.log(`\nOpenCode session-control summary: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
JS
node "$SANDBOX/check.mjs"

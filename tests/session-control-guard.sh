#!/usr/bin/env bash
# Asserts what plugins/session-control promises and can be checked without Claude Code: what its tool
# accepts and refuses, that its code calls nothing that could answer or skip a prompt or change a file,
# a setting or a variable, and that only the advanced settings turn it on.
#
# Its behavior in a session is in plugins/session-control/tests, run with `claude plugin test`, which
# needs the `claude` CLI, so neither this suite nor CI runs those.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
PLUGIN=$REPO_ROOT/plugins/session-control

command -v node >/dev/null || { echo 'FAIL  node is needed to load the mod'; exit 1; }
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills session-control.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT
cp "$PLUGIN/mod/plan.js" "$SANDBOX/plan.mjs" # .mjs: an older node reads .js as CommonJS

cat > "$SANDBOX/check.mjs" <<'JS'
import { readFileSync } from 'node:fs'
import { MAX_NAME, MAX_TEXT, SCHEMA, STEPS, inT3Code, needsApproval, parse, planned, report } from './plan.mjs'

const root = process.argv[2]
let [passed, failed] = [0, 0]
const check = (name, ok) => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
}
const R = { resume: 'go on' }
const accepts = (name, args, list) => check(`accepts ${name}`, parse(args, list).plan !== undefined)
const refuses = (name, args, why, list) => {
  const { plan, error } = parse(args, list)
  check(`refuses ${name}`, plan === undefined && error.includes(why))
}

// Names: one line, bounded, nothing that a command line could read as more than a name.
for (const name of ['atlas', 'Atlas UI', 'café 2.1', '東京', 'a'.repeat(MAX_NAME)]) accepts(`the name ${name.slice(0, 12)}`, { rename: name })
for (const name of ['', ' ', '/clear', '-x', 'a\n/clear', 'a\r/clear', 'a\u2028b', 'a\u202eb', 'a\u0000', 'a;b', '$(x)', '`x`', 'a'.repeat(MAX_NAME + 1), 7, null, ['a'], { a: 1 }]) {
  refuses(`the name ${JSON.stringify(name)?.slice(0, 20)}`, { rename: name }, 'rename')
}

for (const model of ['opus', 'sonnet', 'haiku', 'fable', 'opus[1m]', 'claude-opus-5-6', 'claude-haiku-4-5-20251001', 'claude-opus-5-6[1m]']) accepts(`the model ${model}`, { model, ...R })
for (const model of ['', 'default', 'gpt-5', 'Opus', 'opus haiku', 'opus\n', 'opus\n/clear', 'claude-', 'claude', 'claude-x y', '/clear', 'opus[2m]', 'haiku[1m]', `claude-${'a'.repeat(100)}`, null, 5, ['opus']]) {
  refuses(`the model ${JSON.stringify(model)?.slice(0, 20)}`, { model, ...R }, 'model')
}

for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) accepts(`the effort ${effort}`, { effort, ...R })
for (const effort of ['', 'auto', 'ultracode', 'High', 'high\n', 'high on', null, 3, ['high']]) refuses(`the effort ${JSON.stringify(effort)}`, { effort, ...R }, 'effort')

for (const field of ['compact', 'resume']) {
  const base = field === 'compact' ? R : { compact: 'x' }
  accepts(`${field} with lines and tabs`, { ...base, [field]: 'one\n\ttwo' })
  accepts(`${field} at its limit`, { ...base, [field]: 'x'.repeat(MAX_TEXT) })
  for (const bad of ['', ' \n', 'x'.repeat(MAX_TEXT + 1), 'a\u001b[2J', 'a\u0000', null, 1, {}]) refuses(`${field} ${JSON.stringify(bad).slice(0, 16)}`, { ...base, [field]: bad }, field)
}

accepts('a reload', { reload_plugins: true, ...R })
for (const bad of ['true', 1, null, 'x --force']) refuses(`reload_plugins ${JSON.stringify(bad)}`, { reload_plugins: bad, ...R }, 'reload_plugins')
refuses('an action that is not on the list', { command: 'clear', ...R }, '"command"')
refuses('a slash command as an action', { '/clear': true, rename: 'a' }, '"/clear"')
refuses('no action', {}, 'names none')
refuses('a resume alone', R, 'names none')
refuses('reload_plugins false alone', { reload_plugins: false, ...R }, 'names none')
for (const args of [{ compact: 'x' }, { model: 'opus' }, { effort: 'high' }, { reload_plugins: true }]) refuses(`${Object.keys(args)[0]} without a resume`, args, 'resume is missing')
check('the steps run in one order', parse({ reload_plugins: true, effort: 'high', model: 'opus', compact: 'x', rename: 'a', ...R }).plan.todo.join() === STEPS.join())
check('a plan waits for its turn', parse({ rename: 'a' }).plan.isReady === false)

refuses('a listed family', { model: 'fable', ...R }, 'user_approved', ' Fable, opus')
refuses('an id of a listed family', { model: 'claude-fable-5-2[1m]', ...R }, 'user_approved', 'fable')
refuses('an approval that is no boolean', { model: 'fable', user_approved: 'yes', ...R }, 'user_approved', 'fable')
refuses('an approval that is false', { model: 'fable', user_approved: false, ...R }, 'user_approved', 'fable')
accepts('a listed family the user agreed to', { model: 'fable', user_approved: true, ...R }, 'fable')
accepts('a family that is not listed', { model: 'haiku', ...R }, 'fable')
refuses('an id that is listed whole', { model: 'claude-fable-5-2', ...R }, 'user_approved', 'claude-fable-5-2')
accepts('an id that only shares a part of a word', { model: 'claude-opus-5-6', ...R }, 'opu, opus-5-7')
check('no list, no question', needsApproval('fable', undefined) === null && needsApproval('fable', ' , ') === null)

const costs = (args) => planned(parse({ ...args, ...R }).plan, false).includes('without the prompt cache')
check('a switch alone is told what it costs', costs({ model: 'opus' }) && costs({ effort: 'low' }))
check('nothing else is', !costs({ model: 'opus', compact: 'x' }) && !costs({ reload_plugins: true }))
const t3 = (args) => inT3Code(parse(args).plan).split('\n').slice(1).map((line) => line.match(/t3_thread_\w+/)[0].slice(10)).join()
check('T3 Code: a rename alone sends nothing', t3({ rename: 'a' }) === 'update')
check('T3 Code: a switch comes before the message', t3({ model: 'opus', ...R }) === 'configure,send')
check('T3 Code: a compaction and a reload come before it', t3({ reload_plugins: true, compact: 'x', ...R }) === 'send,send,send')
check('T3 Code: a switch waits for the compaction', t3({ effort: 'low', compact: 'x', ...R }) === 'send,send' && /switch first, with t3_thread_configure .*the effort low/.test(inT3Code(parse({ effort: 'low', compact: 'x', ...R }).plan)))
check('a report names what did not run, and why', report({ done: ['rename: a'], todo: ['model'] }, 'of this') === '- rename: a\n- not run: model, because of this')
check('the schema allows the listed fields only', SCHEMA.additionalProperties === false && [...STEPS, 'resume', 'user_approved'].sort().join() === Object.keys(SCHEMA.properties).sort().join())

const json = (path) => JSON.parse(readFileSync(`${root}/${path}`, 'utf8'))
// The code: what it may ask of Claude Code. A call that is not listed needs a look at whether it could
// answer a prompt, skip one, run something the tool does not name, or change what outlasts the session.
const code = readFileSync(`${root}/plugins/session-control/mod/register.js`, 'utf8')
const calls = [...new Set([...code.matchAll(/\$\s*\??\.\s*(\w+)\s*\??\.\s*(\w+)/g)].map((match) => `$.${match[1]}.${match[2]}`))].sort()
const known = ['$.clock.after', '$.clock.sleep', '$.command.run', '$.env.get', '$.model.complete', '$.prompt.submit', '$.session.compact', '$.session.info', '$.session.messages', '$.session.model', '$.session.surfaces', '$.session.usage', '$.state.get', '$.state.set', '$.tool.register', '$.ui.status']
check(`calls only what is listed (${calls.filter((call) => !known.includes(call)).join(' ')})`, calls.join() === known.join())
// Every other way to reach a call would pass the list above unseen: $['x'], $.x['y'], const { x } = $, const y = $.x.
const hidden = code.match(/\$\s*(\??\.\s*\w+\s*)?(\?\.\s*)?\[|=\s*\$(?![\w{]|\s*\??\.\s*\w+\s*\??\.\s*\w)/g) ?? []
check(`reaches Claude Code by plain names only (${hidden.join(' ')})`, hidden.length === 0)
const events = [...code.matchAll(/\bon\(\s*([^,)]*)/g)].map((match) => match[1].trim()).filter((name) => name !== '').map((name) => name.replace(/^(['"`])(.*)\1$/, '$2')).sort()
check('hooks no permission event', events.join() === 'command.run,config.set,prompt.submit,session.end,session.start,session.state,session.stop,tool.offer,tool.run,turn.complete,turn.start,turn.step')
const [offer, refusal] = [code.match(/on\('tool\.offer', \{ tool: '(\w[\w-]*)' \}, (.*)\n/), code.indexOf("if (agentId !== undefined) return { deny: ")]
check('offers its tool to the main conversation only', offer?.[1] === 'mcp__session-control__after_turn' && offer[2] === '($, e, next) => (e.agentId === undefined ? next(e) : { isOffered: false }))')
check("refuses a subagent's call before anything else", refusal > code.indexOf("on('tool.run'") && !/\bawait\b|\breturn\b/.test(code.slice(code.indexOf("on('tool.run'"), refusal)))
const typed = [...code.matchAll(/ run\(\$, '([\w-]+)'/g)].map((match) => match[1]).sort()
check('runs only its two commands', typed.join() === 'reload-plugins,rename')
check('never submits as the user', !code.includes('asUser'))
const types = readFileSync(`${root}/plugins/session-control/types/index.d.ts`, 'utf8')
const states = [...code.matchAll(/plugin: 'session-control', key: '(\w+)'/g)].map((match) => match[1])
check('declares the state it keeps', states.join() === 'plan,note,switch' && states.every((key) => new RegExp(`^ {6}${key}: `, 'm').test(types)))
const permissions = json('setup/claude/settings.advanced.json').permissions
check('the advanced settings allow this one tool and nothing else', JSON.stringify(permissions) === '{"allow":["mcp__session-control__after_turn"]}')

const manifest = json('plugins/session-control/.claude-plugin/plugin.json')
const entry = json('.claude-plugin/marketplace.json').plugins.find((plugin) => plugin.name === manifest.name)
check("leaves a subagent's requests alone, before anything else", /on\('turn\.step', async function\* \(\$, e, next\) \{\n {4}if \(e\.agentId !== undefined\) return yield\* next\(e\)\n/.test(code))
check('the marketplace names the same version', entry?.version === manifest.version)
check('the advanced settings alone turn it on', json('setup/claude/settings.advanced.json').enabledPlugins[`${manifest.name}@necturalabs`] === true && !JSON.stringify(json('setup/claude/settings.json')).includes(manifest.name))

console.log(`\nSession-control summary: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
JS
node "$SANDBOX/check.mjs" "$REPO_ROOT"

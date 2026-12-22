import {
  SEPARATOR,
  compactWindow,
  contextGroup,
  cpuPercent,
  cpuTimes,
  diskPercent,
  disks,
  TEST_PATTERNS,
  ciState,
  fit,
  gib,
  githubRepo,
  grepTotal,
  logResults,
  groups,
  memory,
  projectGroups,
  share,
} from './stats.js'

const TICK_MS = 2000
const SETTINGS_EVERY = 15 // ticks between settings reads
const CI_EVERY = 30 // ticks between CI reads (a minute)
const TESTS_EVERY = 150 // ticks between test counts (five minutes)

let gpu = null // { dir, vramTotal } of the amdgpu device with the most VRAM, found once per load
let prevCpu = null
let sample = null // the latest { cpu, mem, gpu, ctx }, drawn in the band
let drawn = '' // the sample last drawn, so an unchanged one asks for no redraw
let settingWindow = null
let effortSettings = {} // effortLevel, and modelSettings.<model>.effortLevel per model
let effort = null // what the main loop's last request was sent with
let envWindow
let ticks = 0
let cwd = null // the session's project directory
let project = { ci: null, tests: null, results: null } // CI state, test count, CI's passed and failed
let resultsSha = null // the commit whose CI logs gave `results`
const busy = { ci: false, tests: false } // a read still running is not started again

// shortcut: amdgpu sysfs only; NVIDIA or Intel GPUs show no GPU segment until they get a reader.
async function findGpu($) {
  let best = null
  let cards = []
  try {
    cards = await $.fs.list('/sys/class/drm')
  } catch {
    return null
  }
  for (const card of cards) {
    if (!/^card\d+$/.test(card.name)) continue
    const dir = `/sys/class/drm/${card.name}/device`
    try {
      const vramTotal = Number(await $.fs.read(`${dir}/mem_info_vram_total`))
      if (vramTotal > (best?.vramTotal ?? 0)) best = { dir, vramTotal }
    } catch {
      // not an amdgpu device
    }
  }
  return best
}

async function readGpu($) {
  if (!gpu) return null
  try {
    return {
      busy: Number(await $.fs.read(`${gpu.dir}/gpu_busy_percent`)),
      vramUsed: Number(await $.fs.read(`${gpu.dir}/mem_info_vram_used`)),
      vramTotal: gpu.vramTotal,
    }
  } catch {
    return null
  }
}

async function gpuTemp($) {
  try {
    const hwmon = (await $.fs.list(`${gpu.dir}/hwmon`))[0]
    return Math.round(Number(await $.fs.read(`${gpu.dir}/hwmon/${hwmon.name}/temp1_input`)) / 1000)
  } catch {
    return null
  }
}

async function readSettings($) {
  try {
    const settings = await $.settings.read()
    settingWindow = settings.autoCompactWindow
    effortSettings = { level: settings.effortLevel, perModel: settings.modelSettings ?? {} }
    envWindow = await $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW')
  } catch {
    // keep the last values
  }
}

async function readContext($) {
  try {
    const { context } = await $.session.usage()
    let model = null
    try {
      model = await $.session.model()
    } catch {
      // the figure still shows without the model
    }
    return { model, tokens: context.tokens, window: compactWindow(envWindow, settingWindow, context.window) }
  } catch {
    return null
  }
}

async function run($, argv, timeoutMs = 10000) {
  return $.process.run(argv, { timeoutMs })
}

// Tests declared in the project's tracked files, summed over the languages in TEST_PATTERNS.
async function readTests($) {
  let total = 0
  for (const p of TEST_PATTERNS) {
    const out = await run($, ['git', '-C', cwd, 'grep', '-c', '-I', '-E', p.regex, '--', ...p.paths])
    if (out.exitCode === 0) total += grepTotal(out.stdout)
    else if (out.exitCode !== 1) return null // 1 is "no match"; anything else is no git checkout
  }
  return total
}

// The CI state of the newest pushed commit on this branch, from GitHub Actions through `gh`.
async function readCi($) {
  const origin = await run($, ['git', '-C', cwd, 'remote', 'get-url', 'origin'])
  const repo = origin.exitCode === 0 ? githubRepo(origin.stdout) : null
  const branch = (await run($, ['git', '-C', cwd, 'branch', '--show-current'])).stdout?.trim()
  if (!repo || !branch) return null
  const out = await run($, ['gh', 'run', 'list', '-R', repo, '-b', branch, '-L', '10', '--json', 'databaseId,headSha,status,conclusion'], 20000)
  if (out.exitCode !== 0) return null
  const runs = JSON.parse(out.stdout)
  const state = ciState(runs)
  const sha = runs[0]?.headSha
  // Once a commit's runs have finished, read their logs once for the passed and failed counts.
  if ((state === 'pass' || state === 'fail') && sha !== resultsSha) {
    let results = null
    for (const r of runs.filter((x) => x.headSha === sha)) {
      const log = await run($, ['gh', 'run', 'view', String(r.databaseId), '-R', repo, '--log'], 60000)
      const got = log.exitCode === 0 ? logResults(log.stdout) : null
      if (got) results = { passed: (results?.passed ?? 0) + got.passed, failed: (results?.failed ?? 0) + got.failed }
    }
    resultsSha = sha
    project = { ...project, results }
  }
  return state
}

// Each project figure refreshes in the background, so a slow `gh` never holds up the band.
function settle(key, promise) {
  busy[key] = true
  promise
    .then((value) => {
      project = { ...project, [key]: value }
    })
    .catch(() => {
      project = { ...project, [key]: null }
    })
    .finally(() => {
      busy[key] = false
    })
}

function refreshCi($) {
  if (cwd && !busy.ci) settle('ci', readCi($))
}

function refreshTests($) {
  if (cwd && !busy.tests) settle('tests', readTests($))
}

async function tick($) {
  if (ticks % CI_EVERY === 0) refreshCi($)
  if (ticks % TESTS_EVERY === 0) refreshTests($)
  if (ticks++ % SETTINGS_EVERY === 0) await readSettings($)
  const cur = cpuTimes(await $.fs.read('/proc/stat'))
  const cpu = prevCpu ? cpuPercent(prevCpu, cur) : null
  prevCpu = cur
  if (cpu === null) return
  let mem = null
  try {
    mem = memory(await $.fs.read('/proc/meminfo'))
  } catch {
    // the band shows the rest
  }
  const next = { cpu, mem, gpu: await readGpu($), ctx: await readContext($), project }
  sample = next
  const key = JSON.stringify(next)
  if (key !== drawn) {
    drawn = key
    $.ui.invalidate('ui.render')
  }
}

async function safeTick($) {
  try {
    await tick($)
  } catch {
    // /proc unreadable: the band stays as last drawn
  }
}

async function report($) {
  const lines = []
  let cpu = sample?.cpu
  if (cpu === undefined) {
    const before = cpuTimes(await $.fs.read('/proc/stat'))
    await $.clock.sleep(250)
    cpu = cpuPercent(before, cpuTimes(await $.fs.read('/proc/stat')))
  }
  let load = ''
  try {
    load = ` · load ${(await $.fs.read('/proc/loadavg')).split(' ').slice(0, 3).join(' ')}`
  } catch {
    // no load average on this kernel
  }
  lines.push(`CPU   ${cpu}%${load}`)
  let mem = null
  try {
    mem = memory(await $.fs.read('/proc/meminfo'))
  } catch {
    // no meminfo; the RAM line is left out
  }
  if (mem) {
    lines.push(
      `RAM   ${gib(mem.used)} / ${gib(mem.total)} GB (${share(mem.used, mem.total)}%)` +
        (mem.swapTotal > 0 ? ` · swap ${gib(mem.swapUsed)} / ${gib(mem.swapTotal)} GB` : ''),
    )
  }
  const g = await readGpu($)
  if (g) {
    const temp = await gpuTemp($)
    lines.push(
      `GPU   ${g.busy}% · VRAM ${gib(g.vramUsed)} / ${gib(g.vramTotal)} GB` + (temp !== null ? ` · ${temp}°C` : ''),
    )
  }
  try {
    const out = await $.process.run(['df', '-B1', '--output=source,size,used,avail,target', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'efivarfs', '-x', 'overlay'], {
      timeoutMs: 5000,
    })
    if (out.exitCode !== 0) throw new Error(out.stderr)
    for (const d of disks(out.stdout)) {
      lines.push(`Disk  ${d.target} ${gib(d.used)} / ${gib(d.size)} GB (${diskPercent(d)}%)`)
    }
  } catch {
    lines.push('Disk  df failed')
  }
  return lines.join('\n')
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'sysres', description: 'Show CPU, memory, GPU and disk use', immediate: true })
    } catch {
      // registration refused; the band still works without /sysres
    }
    gpu = await findGpu($)
    cwd = e.cwd ?? null
    // Nothing draws outside a person's session, so -p runs and the SDK sample nothing.
    if (e.isInteractive) {
      safeTick($)
      $.clock.every(TICK_MS, () => safeTick($))
    }
    return next(e)
  })

  // Observe only: note the main loop's effort and pass the request on unchanged.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId && e.effort !== undefined && e.effort !== effort) {
      effort = e.effort
      $.ui.invalidate('ui.render')
    }
    return yield* next(e)
  })

  on('command.run', { command: 'sysres' }, async ($) => ({ text: await report($) }))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!sample || e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const id = String(sample.ctx?.model ?? '').replace(/\[.*\]$/, '')
    const configured = effortSettings.perModel?.[id]?.effortLevel ?? effortSettings.level
    const right = sample.ctx && contextGroup({ ...sample.ctx, effort: effort ?? configured })
    const left = fit([...groups(sample), ...projectGroups(sample.project)], right, e.props.bodyColumns)
    const part = (g, p, i) =>
      p.role === 'failed'
        ? Text({ key: `${g.key}-${i}`, bold: true, color: 'error', children: [p.text] })
        : p.role === 'value'
        ? Text({ key: `${g.key}-${i}`, bold: true, color: g.color ?? 'text', children: [p.text] })
        : Text({ key: `${g.key}-${i}`, color: 'inactive', children: [p.text] })
    const draw = (g) => Box({ key: g.key, flexDirection: 'row', flexShrink: 0, children: g.parts.map((p, i) => part(g, p, i)) })
    const row = []
    left.forEach((g, i) => {
      if (i > 0) row.push(Text({ children: [SEPARATOR] }))
      row.push(draw(g))
    })
    const ours = Box({
      flexDirection: 'row',
      justifyContent: 'space-between',
      width: e.props.bodyColumns,
      children: [Box({ flexDirection: 'row', children: row }), ...(right ? [draw(right)] : [])],
    })
    const theirs = await next(e)
    return theirs ? Box({ flexDirection: 'column', children: [ours, theirs] }) : ours
  })
}

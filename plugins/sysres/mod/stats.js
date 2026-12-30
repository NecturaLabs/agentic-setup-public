// Pure parsers, formatters and layout for the band; no mods API calls.

const WARN = 70
const ALERT = 90
const SIZE = /^\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*$/

// Busy and total jiffies from the aggregate `cpu` line of /proc/stat; iowait counts as idle.
export function cpuTimes(procStat) {
  const fields = procStat.split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number)
  const total = fields.reduce((a, b) => a + b, 0)
  return { busy: total - fields[3] - fields[4], total }
}

export function cpuPercent(prev, cur) {
  const total = cur.total - prev.total
  if (!(total > 0)) return 0
  return Math.min(100, Math.max(0, Math.round(((cur.busy - prev.busy) / total) * 100)))
}

// Bytes in use as `free` counts them (total less available), or null when the kernel lacks them.
export function memory(meminfo) {
  const kb = {}
  for (const line of meminfo.split('\n')) {
    const m = /^(\w+):\s+(\d+)/.exec(line)
    if (m) kb[m[1]] = Number(m[2]) * 1024
  }
  if (kb.MemTotal === undefined || kb.MemAvailable === undefined) return null
  return {
    used: kb.MemTotal - kb.MemAvailable,
    total: kb.MemTotal,
    swapUsed: (kb.SwapTotal ?? 0) - (kb.SwapFree ?? 0),
    swapTotal: kb.SwapTotal ?? 0,
  }
}

// `df -B1 --output=source,size,used,avail,target` rows after the header. The target comes last
// so a mount path with spaces stays whole; one row per source device, so btrfs subvolumes
// mounted from the same device count once.
export function disks(dfOut) {
  const seen = new Set()
  const rows = []
  for (const line of dfOut.trim().split('\n').slice(1)) {
    const [source, size, used, avail, ...target] = line.trim().split(/\s+/)
    const d = { source, target: target.join(' '), size: Number(size), used: Number(used), avail: Number(avail) }
    if (!(d.size > 0) || Number.isNaN(d.used + d.avail) || seen.has(source)) continue
    seen.add(source)
    rows.push(d)
  }
  return rows
}

// Use% as df prints it: used over what non-root users can reach, rounded up.
export function diskPercent(d) {
  const reach = d.used + d.avail
  return reach > 0 ? Math.ceil((d.used / reach) * 100) : 0
}

// Tokens from 500000, "500000", "500k" or "1M"; a bare 100-1000 means thousands (as /autocompact takes it), but not in the
// environment variable.
export function parseSize(value, bareThousands = true) {
  if (typeof value === 'boolean' || value === null || value === undefined) return null
  const m = SIZE.exec(String(value))
  if (!m) return null
  let n = Number(m[1])
  const suffix = m[2].toLowerCase()
  if (suffix === 'k' || (bareThousands && !suffix && n >= 100 && n <= 1000)) n *= 1000
  else if (suffix === 'm') n *= 1_000_000
  return n > 0 ? Math.floor(n) : null
}

// The models Claude Code compacts near 400K by default: Fable and Mythos, every 5.x, Opus 4.7 and later.
const AUTO_WINDOW = 400_000
const MIN_WINDOW = 100_000
const AUTO_WINDOW_MODELS = /^claude-(?:(?:fable|mythos)-|(?:opus|sonnet|haiku)-(?:[5-9]|\d\d)(?!\d)|opus-4-(?:[7-9]|\d\d)(?!\d))/

// A model id as settings name it: no release date, no `[1m]`.
export function modelKey(model) {
  return String(model ?? '').replace(/(?:-\d{8})?(?:\[.*\])?$/, '')
}

// What the settings save for a model: the entry under its full name, which Claude Code writes, beats one under its alias
// (`opus`). shortcut: the alias counts for every model of its family; Claude Code applies it to the newest one only.
export function savedFor(perModel, model, field) {
  const alias = /^claude-([a-z]+)-/.exec(String(model ?? ''))?.[1]
  return perModel?.[modelKey(model)]?.[field] ?? perModel?.[alias]?.[field]
}

// The auto-compact window: the environment's, at least 100K, else the one saved for the model, else the general one, capped
// at the model's window. Unset or "auto" is Claude Code's default.
export function compactWindow(envValue, settings, model, modelWindow) {
  const key = modelKey(model)
  const asked = parseSize(envValue, false)
  const env = asked === null ? null : Math.max(asked, MIN_WINDOW)
  const saved = savedFor(settings?.modelSettings, model, 'autoCompactWindow') ?? settings?.autoCompactWindow
  const window = env ?? parseSize(saved) ?? (AUTO_WINDOW_MODELS.test(key) ? AUTO_WINDOW : null)
  if (modelWindow && (window === null || window > modelWindow)) return modelWindow
  return window
}

export function gib(bytes) {
  return (bytes / 2 ** 30).toFixed(1)
}

export function tokens(n) {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`
  return `${Math.round(n / 1000)}k`
}

export function share(used, total) {
  return total > 0 ? Math.round((used / total) * 100) : 0
}

// A theme key for a percentage, or undefined below the warning level.
export function level(percent) {
  return percent >= ALERT ? 'error' : percent >= WARN ? 'warning' : undefined
}

// shortcut: binary GiB figures under a GB label, as Task Manager and the VRAM box print them.
const size = (used, total) => ` ${gib(used)}/${Math.round(total / 2 ** 30)} GB`

// The band as groups shaped LABEL PERCENT [detail], so the eye can run along the percentages:
// parts { text, role }, where `label` and `detail` draw muted and `value` (the percentage) bold in
// the text colour, or in the group's colour once it reaches the warning level. Groups are in
// reading order; `drop` ranks which go first when the row is too narrow (higher drops first).
export function groups(s) {
  const out = []
  const g = (key, label, percent, drop, detail) =>
    out.push({
      key,
      color: level(percent),
      drop,
      parts: [
        { text: `${label} `, role: 'label' },
        { text: `${percent}%`, role: 'value' },
        ...(detail ? [{ text: detail, role: 'detail' }] : []),
      ],
    })
  g('cpu', 'CPU', s.cpu, 0)
  if (s.mem) g('ram', 'RAM', share(s.mem.used, s.mem.total), 1, size(s.mem.used, s.mem.total))
  if (s.gpu) {
    g('gpu', 'GPU', s.gpu.busy, 2)
    g('vram', 'VRAM', share(s.gpu.vramUsed, s.gpu.vramTotal), 3, size(s.gpu.vramUsed, s.gpu.vramTotal))
  }
  return out
}

// "claude-opus-5-5[1m]" or "opus" as /model shows it, to "Opus 5.5" or "Opus"; anything else as given.
export function modelName(model) {
  const id = String(model ?? '').replace(/\[.*\]$/, '')
  // version parts are one or two digits, so a date suffix (claude-sonnet-4-20250514) is not read as one
  const m = /(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?![\d])(?:-(\d{1,2})(?![\d]))?)?/i.exec(id)
  if (!m) return id
  const family = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
  return m[2] ? `${family} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : family
}

export function contextGroup(ctx) {
  if (!ctx) return null
  const name = [ctx.model && modelName(ctx.model), ctx.effort].filter(Boolean).join(' ')
  const model = name ? [{ text: `${name.toUpperCase()}${SEPARATOR}`, role: 'label' }] : []
  if (ctx.tokens === undefined || !(ctx.window > 0)) {
    return { key: 'ctx', color: undefined, drop: -1, parts: [...model, { text: 'CTX ', role: 'label' }, { text: '—', role: 'label' }] }
  }
  const p = share(ctx.tokens, ctx.window)
  return {
    key: 'ctx',
    color: level(p),
    drop: -1,
    parts: [
      ...model,
      { text: 'CTX ', role: 'label' },
      { text: `${p}%`, role: 'value' },
      { text: ` ${tokens(ctx.tokens)}/${tokens(ctx.window)}`, role: 'detail' },
    ],
  }
}

export const SEPARATOR = '   '
const GAP = 4 // least space between the resources and the context figure

export function width(group) {
  return group.parts.reduce((n, p) => n + p.text.length, 0)
}

// Drops the lowest-ranked resource groups until the row fits `columns`; the context figure stays.
export function fit(left, right, columns) {
  const kept = [...left]
  const total = () =>
    kept.reduce((n, g) => n + width(g), 0) +
    Math.max(0, kept.length - 1) * SEPARATOR.length +
    (right ? GAP + width(right) : 0)
  while (kept.length > 1 && total() > columns) {
    const worst = kept.reduce((a, b) => (b.drop > a.drop ? b : a))
    kept.splice(kept.indexOf(worst), 1)
  }
  return kept
}

// shortcut: tests are counted by their declaration per language with `git grep -c`, not by running a
// runner, so parametrised cases count once and a project's own harness (shell checks) counts 0.
export const TEST_PATTERNS = [
  { lang: 'rust', regex: '#\\[(tokio::)?test\\]', paths: [':(glob)**/*.rs'] },
  {
    lang: 'js',
    regex: '^\\s*(it|test)(\\.(only|skip|todo|each\\(.*\\)))?\\s*\\(',
    paths: [':(glob)**/*.test.*', ':(glob)**/*.spec.*'],
  },
  { lang: 'python', regex: '^\\s*(async\\s+)?def test_', paths: [':(glob)**/test_*.py', ':(glob)**/*_test.py'] },
  { lang: 'go', regex: '^func Test[A-Z_]', paths: [':(glob)**/*_test.go'] },
  { lang: 'csharp', regex: '\\[(Test|Fact|Theory|TestCase|TestMethod)\\b', paths: [':(glob)**/*.cs'] },
  { lang: 'cpp', regex: '^\\s*(TEST(_F|_P)?\\(|IMPLEMENT_(SIMPLE|COMPLEX)_AUTOMATION_TEST)', paths: [':(glob)**/*.cpp', ':(glob)**/*.cc'] },
  { lang: 'gdscript', regex: '^func test_', paths: [':(glob)**/*.gd'] },
]

// The sum of `git grep -c` output lines ("path:count"); a path may itself hold colons.
export function grepTotal(out) {
  let n = 0
  for (const line of String(out ?? '').split('\n')) {
    const m = /:(\d+)$/.exec(line.trim())
    if (m) n += Number(m[1])
  }
  return n
}

export function thousands(n) {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

// owner/name from an origin URL on GitHub, else null.
export function githubRepo(url) {
  const m = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(url ?? '').trim())
  return m ? `${m[1]}/${m[2]}` : null
}

// The CI state of the newest pushed commit from `gh run list --json headSha,status,conclusion`
// (newest first): 'fail' if any of its runs failed, 'running' while any is unfinished, 'pass' when
// every finished run succeeded or was skipped; null when there are no runs.
export function ciState(runs) {
  if (!Array.isArray(runs) || runs.length === 0) return null
  const sha = runs[0].headSha
  const mine = runs.filter((r) => r.headSha === sha)
  if (mine.some((r) => ['failure', 'timed_out', 'startup_failure', 'action_required'].includes(r.conclusion))) return 'fail'
  if (mine.some((r) => r.status !== 'completed')) return 'running'
  return mine.some((r) => r.conclusion === 'success') ? 'pass' : null
}

const CI = {
  pass: { text: '✓ passing', color: 'success' },
  fail: { text: '✗ failing', color: 'error' },
  running: { text: 'running', color: 'warning' },
  none: { text: 'N/A', color: 'inactive' },
}

// The project groups: the CI state, N/A when it is not known (no GitHub checkout, no runs, gh
// failing), and the test count, left out when none are found.
export function projectGroups(p) {
  const ci = CI[p?.ci] ?? CI.none
  const out = [
    {
      key: 'ci',
      color: ci.color,
      drop: 1.5,
      parts: [
        { text: 'CI ', role: 'label' },
        { text: ci.text, role: 'value' },
      ],
    },
  ]
  if (Number.isInteger(p?.tests) && p.tests > 0) {
    const r = p.results
    out.push({
      key: 'tests',
      color: undefined,
      drop: 2.5,
      parts: [
        { text: thousands(p.tests), role: 'value' },
        { text: p.tests === 1 ? ' test' : ' tests', role: 'detail' },
        // what the newest finished CI run passed and failed, failures in the error colour
        ...(r
          ? [
              { text: ', ', role: 'detail' },
              { text: thousands(r.passed), role: 'value' },
              { text: ' passed, ', role: 'detail' },
              { text: thousands(r.failed), role: r.failed > 0 ? 'failed' : 'value' },
              { text: ' failed', role: 'detail' },
            ]
          : []),
      ],
    })
  }
  return out
}

// Passed and failed test counts from a CI run's log (`gh run view --log`, "job<TAB>step<TAB>line"),
// from the summary lines the common runners print: cargo, bun and `claude plugin test`, jest,
// vitest, pytest, go -v, and any "N passed, M failed" summary (shell harnesses). A matrix runs the
// same tests once per entry, so jobs that differ only in their "(...)" suffix count once, at the
// largest. Null when the log holds none of these lines.
export function logResults(log) {
  const jobs = new Map() // job name without its matrix suffix -> { passed, failed } per job
  for (const raw of String(log ?? '').split('\n')) {
    const tab = raw.split('\t')
    const job = tab.length >= 3 ? tab[0] : ''
    const line = (tab.length >= 3 ? tab.slice(2).join('\t') : raw)
      .replace(/\x1b\[[0-9;:]*m/g, '')
      .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '')
    const counts = summary(line)
    if (!counts) continue
    const group = job.replace(/\s*\(.*\)$/, '')
    const runs = jobs.get(group) ?? new Map()
    const r = runs.get(job) ?? { passed: 0, failed: 0 }
    r.passed += counts[0]
    r.failed += counts[1]
    runs.set(job, r)
    jobs.set(group, runs)
  }
  if (jobs.size === 0) return null
  let passed = 0
  let failed = 0
  for (const runs of jobs.values()) {
    const best = [...runs.values()].reduce((a, b) => (b.passed + b.failed > a.passed + a.failed ? b : a))
    passed += best.passed
    failed += best.failed
  }
  return { passed, failed }
}

// [passed, failed] from one runner summary line, or null.
function summary(line) {
  const n = (v) => Number(v ?? 0)
  let m
  if ((m = /^test result: \w+\. (\d+) passed; (\d+) failed/.exec(line))) return [n(m[1]), n(m[2])]
  if ((m = /^\s*(\d+) pass$/.exec(line))) return [n(m[1]), 0]
  if ((m = /^\s*(\d+) fail$/.exec(line))) return [0, n(m[1])]
  if ((m = /^Tests:\s+(?:(\d+) failed, )?(?:\d+ \w+, )*(\d+) passed/.exec(line))) return [n(m[2]), n(m[1])]
  if ((m = /^\s*Tests\s+(?:(\d+) failed \| )?(\d+) passed/.exec(line))) return [n(m[2]), n(m[1])]
  if ((m = /^=+ (?:(\d+) failed, )?(\d+) passed.* in [\d.]+s/.exec(line))) return [n(m[2]), n(m[1])]
  if (/^\s*--- PASS: /.test(line)) return [1, 0]
  if (/^\s*--- FAIL: /.test(line)) return [0, 1]
  if ((m = /\b(\d+) passed, (\d+) failed\b/.exec(line))) return [n(m[1]), n(m[2])]
  return null
}

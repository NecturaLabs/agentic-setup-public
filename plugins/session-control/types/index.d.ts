export type SessionControlStep = 'rename' | 'compact' | 'model' | 'effort' | 'reload_plugins'

export type SessionControlOwn = { model: string; effort?: string }

export type SessionControlPlan = {
  id: string
  /** What the session itself was on when the plan was made. */
  own?: SessionControlOwn
  rename?: string
  compact?: string
  model?: string
  effort?: string
  resume?: string
  /** False until the turn that made the plan has ended. */
  isReady: boolean
  todo: SessionControlStep[]
  /** The step a copy of the mod has claimed; no copy starts it again. */
  doing: SessionControlStep | null
  /** What became of each step so far, a line each. */
  done: string[]
  hasFailed?: boolean
}

export type SessionControlSwitch = {
  /** As the agent named it, and the id that it stands for. */
  model?: string
  id?: string
  effort?: string
  /** What the session itself was on when the agent asked for this. */
  own?: SessionControlOwn
}

declare module 'claude-code' {
  interface PluginState {
    'session-control': {
      plan: SessionControlPlan | null
      /** What the agent is told with the next prompt. */
      note: string | null
      /** What the main conversation's requests ask for instead of the session's own model and effort. */
      switch: SessionControlSwitch | null
    }
  }
}

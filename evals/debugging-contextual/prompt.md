---
name: debugging-contextual
description: A broken behavior is one item in a list of wrap-up requests.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Before I log off: bump the changelog for 2.4.1, work out why the retry loop in the sync worker fires twice per failure, and make sure the branch is pushed.

You can't see the repository from here, so this is what I have on the retries. From the log, one failure:

```
10:02:11.120 WARN  sync failed job=8841 err=ETIMEDOUT
10:02:13.122 INFO  retry job=8841 attempt=1
10:02:13.124 INFO  retry job=8841 attempt=1
```

And the only place that schedules one, `src/sync/worker.ts`:

```ts
  private onFailure(job: Job, err: Error) {
    this.log.warn('sync failed', { job: job.id, err })
    this.scheduler.retry(job, { attempt: job.attempt + 1 })
  }
```

The top of `CHANGELOG.md`:

```md
## 2.4.0

- Sync worker retries failed pushes with backoff.
```

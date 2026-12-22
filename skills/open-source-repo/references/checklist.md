# Open-source checklist

## Contents

- [1. Community health files](#1-community-health-files)
- [2. Contributor on-ramp](#2-contributor-on-ramp)
- [3. Security policy and disclosure](#3-security-policy-and-disclosure)
- [4. Repository settings](#4-repository-settings)
- [5. CI and supply chain](#5-ci-and-supply-chain)
- [6. Releases, notes and changelog](#6-releases-notes-and-changelog)
- [7. Licensing and provenance](#7-licensing-and-provenance)
- [8. Governance and continuity](#8-governance-and-continuity)
- [9. Package metadata](#9-package-metadata)
- [10. Sibling and organisation repositories](#10-sibling-and-organisation-repositories)
- [Maintain: recurring jobs](#maintain-recurring-jobs)

Each line: what to check, then the source key (see `sources.md`). MUST and SHOULD are the source's
own words where it has them.

## 1. Community health files

- `README.md`: what it is, install, a quick start (first five minutes), how to get help, how to
  contribute, licence; a Community section linking every file below. README facts must match the
  code. (OSG-start; OSSF-0 `description_good`, `interact`; OSSF-1 `documentation_quick_start`)
- `LICENSE` file(s) with an OSI licence GitHub detects; a dual licence keeps both texts and states
  the choice in README and the manifest. (OSSF-0 `floss_license`, `license_location`)
- `CODE_OF_CONDUCT.md`: the current Contributor Covenant (3.0) text itself, with the reporting
  method and the enforcement section filled in, not a summary. Who acts as moderator is named. (CC;
  GH-health; OSG-start)
- `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`; `ACCESSIBILITY.md` for anything
  with a user interface. (GH-defaults lists all of them)
- Issue forms with `blank_issues_enabled: false` and contact links (questions, private security
  report); a PR template with the checks. The community-profile API reports `issue_template: null`
  for forms; that is an API quirk, not a gap.
- Community profile at 100%: the one item files cannot fix is "accept content reports" (Settings →
  Moderation options → Reported content; UI only).

## 2. Contributor on-ramp

- CONTRIBUTING has: a first-contribution path (find an issue, fork, branch, checks, sign-off, PR),
  what fits and what will be declined (scope and non-goals), "propose first" for large changes, how
  to run the tests, the commit convention, and honest response expectations for the maintainer
  count. (OSG-start; OSG-best; OSSF-0 `contribution`, `contribution_requirements`)
- `good first issue` and `help wanted` labels exist, are documented, and sit on 3 to 5 bounded open
  issues with checkable criteria. (GH-labels; OSG-best)
- A public place for questions: Discussions (Q&A, Ideas) or a stated rule that questions are
  issues; private e-mail only for private matters. (OSG-community; GH-discuss)
- When the issue tracker is the maintainers' backlog, issue creation is collaborators only
  (GraphQL `updateRepository(issueCreationPolicy: COLLABORATORS_ONLY)`; REST does not take it),
  and CONTRIBUTING, SUPPORT and the issue-form config send everyone else to Discussions, where a
  maintainer files the issue. Pull request creation stays open to all
  (`pullRequestCreationPolicy: ALL`) unless the owner closes contributions. (GH-issue-policy)
- Written words have a standard: a writing skill or guide for PR bodies, reviews, comments, issues
  and UI copy (outcome first, then one line per blocking point, then the detail someone needs to act on it; no
  filler).
- A pull request template asks for **Verification** (what ran, what was seen, what could not be
  checked; "tests pass" alone is not enough) and, for anything visible, screenshots or a
  `No visible change: <why>` line. A non-required check on UI paths nudges for them, reading only
  the event payload (body through `env:`, HTML comments stripped) with `permissions: {}`, so fork
  PRs run it too; a required check must not be path-filtered.
- A roadmap with explicit non-goals (`docs/roadmap.md` or similar). (OSSF-1 `documentation_roadmap`)
- Social preview image uploaded (UI only, Settings → Social preview, file input
  `#repo-image-file-input` in a signed-in browser; 1280×640, under 1 MB): a real render of the
  product, never a generated mock-up. (GH-social)
- Organisation profile: avatar, description and website set (`PATCH /orgs/<o>` takes description
  and `blog`; the avatar is UI only). The account's profile name is public: it is the author of
  every web merge, so the owner chooses which name it shows.

## 3. Security policy and disclosure

- `SECURITY.md`: a private channel as an https link (private vulnerability reporting enabled) and an
  e-mail; what to include; acknowledgement within 14 days (MUST; 7 is better); a disclosure process
  and window (for example 90 days, coordinated); advisories (GHSA) and CVEs; credit; supported
  versions; scope. Scorecard reads the link, the free text and words like "disclos", "vuln" and a
  number of days. (OSSF-0 `vulnerability_report_*`; OSSF-1 `vulnerability_response_process`; SC
  Security-Policy; GH-advisories)
- `SECURITY.md` also says what counts as a vulnerability (crossing a security boundary: an
  untrusted party gains access, permissions or control) versus a robustness bug for the issue
  tracker, and sets good-faith research rules (test only what you own or may test, no disruption,
  no exploitation beyond a demonstration). A legal safe-harbour promise is the owner's decision.
- Release notes name each fixed vulnerability (MUST `release_notes_vulns`): the notes generator has
  a Security section and a documented way to mark a commit for it.
- Static analysis on (CodeQL default setup for every language present); medium-or-higher findings
  fixed within 60 days (OSSF-0 `static_analysis_fixed`, `vulnerabilities_fixed_60_days`); a false
  positive dismissed only after reading every flagged site, with a reason.
- A security document (threat model, trust boundaries, what users can and cannot expect) for silver.
  (OSSF-1 `documentation_security`, `assurance_case`)

## 4. Repository settings

Read with `gh api repos/<o>/<r>` and its `security_and_analysis`, `/community/profile`,
`/rulesets`, `/actions/permissions`, `/environments`, `/immutable-releases`,
`/private-vulnerability-reporting`, `/code-scanning/default-setup`.

- Secret scanning, push protection, non-provider patterns and validity checks on; Dependabot alerts
  and security updates on; private vulnerability reporting on.
- Actions: `sha_pinning_required` on; allowed actions restricted where practical; fork PR runs need
  approval; the default token read-only and unable to approve PRs.
- Organisation Actions policy: inventory every repository's `uses:` first (each repo's
  `.github/workflows` and `.github/actions` through the contents API), then set allowed actions to
  `selected` with GitHub-owned plus the patterns in use, which breaks nothing. Organisation-wide
  `sha_pinning_required` and `can_approve_pull_request_reviews: false` break private repositories
  with tag-pinned actions or Dependabot auto-approve workflows: where they exist, set both per
  public repository and file the rest, rather than breaking sibling projects.
- Branch rulesets name each protected branch explicitly (`refs/heads/main`, not
  `~DEFAULT_BRANCH`, which moves when the default branch changes). Two per branch, because a
  bypass covers its whole ruleset: one with no bypass at all (no deletion, no force push), and one
  for the merge gate (pull request required with an approval, required status checks by job name
  with the Actions integration id 15368, `update` restricted, merge method fixed) that only
  organisation admins bypass. Whether admins bypass always (direct pushes) or only through a pull
  request, and whether CI may be bypassed, is the owner's call. (Scorecard Branch-Protection)
- A development branch, where the project wants one (many don't need it): `dev` as the default branch takes all work, so
  contributors and Dependabot target it; the release branch takes only `dev`, enforced by a
  required "Source branch" check, with `pull_request_target` (API only, never checking out PR
  code) moving PRs opened against the release branch to `dev`.
- Tag ruleset on release tags and immutable releases (draft → attach every asset → publish).
  `softprops/action-gh-release` creates a prerelease published at once, so pass `draft: true` and
  publish with `gh release edit <tag> --draft=false`; any job that adds assets after publishing
  moves before it (a job downstream of a `continue-on-error` or skippable job needs an explicit
  `if: ${{ !cancelled() && needs.<job>.result == 'success' }}`). Turn immutability on only once
  that workflow is on the release branch. Deleting an immutable release with `--cleanup-tag`
  still works; the tag name is never reusable.
- Release and deploy secrets in environments limited to the release refs, optionally with a
  reviewer, declared only by the jobs that use them. A reusable workflow's job with
  `environment:` reads the environment's secret itself, so the caller passes nothing. An
  organisation secret with visibility `all` reaches every public repository's branch workflows:
  limit it to the repositories that use it (`selected`; add one later with
  `PUT /orgs/<o>/actions/secrets/<name>/repositories/<repo id>`, no value needed).
- Moving a secret whose value nobody can read: create the environment, then push a one-off
  workflow on a temporary branch that seals the value to the environment's public key (libsodium
  sealed box, hash-pinned PyNaCl installed before the secret is in the environment) and prints
  only the ciphertext; `PUT` it with `encrypted_value` and `key_id`, then delete the branch, the
  runs and the old secret once the workflows on the release branch read the environment.
- Web commit sign-off required when the project uses the DCO. (GH-signoff)
- About: description, homepage, topics.

## 5. CI and supply chain

- Every job runs on GitHub-hosted runners, which are free for public repositories: never a
  self-hosted runner, which would run a stranger's PR code on a persistent machine. Check the
  organisation's runner groups too: any group with self-hosted runners has
  `allows_public_repositories: false`. (GH-harden)
- Tests run on every push and pull request on hosted runners, with a report. (OSSF-1
  `automated_integration_testing` MUST; SC CI-Tests)
- Workflows: `permissions: {}` at the top and least privilege per job; every action pinned to a
  40-character SHA with the version comment; no `${{ }}` of untrusted input inside `run:` (pass it
  through `env:`); no `pull_request_target` or `workflow_run` running PR code; `persist-credentials:
  false` unless a step pushes; the build cache written only from the default branch, and release
  builds and release tests take nothing from a shared cache (CodeQL
  `actions/cache-poisoning`). (GH-harden; SC Token-Permissions, Pinned-Dependencies, Dangerous-Workflow)
- A stated minimum toolchain (MSRV, `engines`, `requires-python`) is checked by a CI job on that
  version; a fresh resolve can need a newer one than the manifest claims (a library without a
  lockfile). Documentation builds with warnings denied (`RUSTDOCFLAGS=-D warnings cargo doc`), so
  broken links in the public API docs fail CI.
- Tools fetched at run time are pinned with a lockfile or checksum; the release toolchain is pinned
  or recorded. No `npx`/`bunx` of an unlocked package while a token is in the job: deploy with
  the service's REST API and curl, the token in a header file, never on a command line (Netlify:
  `POST /api/v1/sites/<id>/deploys` with the zip, poll `/api/v1/deploys/<id>` until `ready`;
  `netlify.toml` in the zip is honoured). rustup publishes checksums, not signatures: download
  `static.rust-lang.org/rustup/archive/<version>/<target>/rustup-init` and compare it with a SHA-256
  recorded in the repository, never one fetched beside it. (SC Pinned-Dependencies)
- Only for a site behind Cloudflare with a strict content security policy: Cloudflare injects inline
  scripts (JavaScript detections, email obfuscation) that the policy refuses. JavaScript
  detections has no per-hostname switch; `Cache-Control: ..., no-transform` from the origin stops
  both for that host (more specific header rules replace, not merge, on Netlify).
- Dependency policy: Dependabot (or Renovate) for packages and actions; a licence and advisory gate
  (`cargo deny`, `npm audit`, `pip-audit`…) on changes and on a weekly schedule; each ignore
  carries a reason and is rechecked. (OSSF-1 `dependency_monitoring`; SC Vulnerabilities)
- Scorecard workflow (`ossf/scorecard-action`, results to code scanning, `publish_results`) and
  badge: a new external service, so the owner decides; once approved it runs on pushes to the
  default branch, weekly and on `branch_protection_rule`. (SC)
- Release archives carry signed SLSA build provenance (`actions/attest-build-provenance`, job
  permissions `id-token: write` and `attestations: write`, granted by a calling workflow too), and
  SECURITY.md says how to verify (`gh attestation verify <file> --repo <o>/<r>`). (SC
  Signed-Releases)
- Scanner alerts are read site by site before dismissal: CodeQL's `rust/hard-coded-cryptographic-
  value` can flag plain widget ids, and `actions/cache-poisoning` flags a workflow testing a
  commit already proven to be on the release branch with no cache; dismiss those as false
  positives with the reason. (GH-code-scanning)
- SBOM attached to releases (GitHub serves SPDX at `/dependency-graph/sbom`). (SC SBOM)

## 6. Releases, notes and changelog

- Each release has human-readable notes, not a raw log, with Security and Breaking changes
  sections first; the generator implements it and has a self-test. (OSSF-0 `release_notes`; KAC;
  API-GL C-RELNOTES; CC)
- Release notes credit outside contributors: each line ends `by @login` (or `by @a and @b`) from
  the commit's author and `Co-authored-by:` trailers, the GitHub login taken from a no-reply
  address and otherwise the author's name, never an e-mail address; a New contributors section
  names first-timers with their pull request (`@x made their first contribution in #N`).
  Maintainers and bots may be left out where nearly every commit is theirs. The generator's
  self-test covers it. (GH-relnotes)
- Releases appear on this repository's Releases page, versions are unique, tags exist for them;
  CHANGELOG links resolve (a link to a tag with no Release object 404s on `/releases/tag/`; link
  `/tree/<tag>` instead). (OSSF-0 `version_unique`, `version_tags`; KAC)
- Signed releases or provenance (`actions/attest-build-provenance`, signature files) and OS code
  signing for shipped binaries. (OSSF-1 `signed_releases`; SC Signed-Releases)
- Publishing jobs ship the commit the identity check verified, not a tag that could have moved.

## 7. Licensing and provenance

- Manifest licence is a valid SPDX expression; inbound = outbound stated in CONTRIBUTING and README.
- DCO sign-off asked for, explained and checked (a CI job on PRs, or web sign-off); commit subjects
  checked when notes are generated from them. (DCO; OSSF-1 `dco`; CC)
- REUSE: `LICENSES/` and `REUSE.toml` (or per-file SPDX headers), `reuse lint` in CI. (REUSE)
- Bundled assets and fonts carry their licence text and a row naming it; no code copied from an
  incompatible licence.

## 8. Governance and continuity

- `GOVERNANCE.md`: decision model, roles, how to become a maintainer. (OSSF-1 `governance`,
  `roles_responsibilities`; OSG-gov)
- Access continuity: at least two people can administer the repository, release and rotate
  secrets, or a documented recovery path. Owner decision. (OSSF-1 `access_continuity`, `bus_factor`)
- OpenSSF Best Practices badge: the owner registers; link the badge within 48 hours of earning it.
  (OSSF-1 `documentation_achievements`) Signing in with GitHub asks `user:email` and `read:org`;
  skip the organisation grant and enter the repository URL by hand. Its detector recognises only
  `LICENSE`, `COPYING`, `<PREFIX>-LICENSE` (optionally `.md`/`.txt`) or a `LICENSES/` directory,
  so Rust's `LICENSE-MIT` + `LICENSE-APACHE` is overridden to Unmet on every save.
- Commit signing: an SSH key registered as a signing key (`gh ssh-key add --type signing`) and
  repository-local `gpg.format ssh`, `user.signingkey`, `commit.gpgsign`, `tag.gpgsign`. Vigilant
  mode marks every past unsigned commit by the account Unverified, retroactively, including a
  rewritten published history: an owner decision, not a default.

## 9. Package metadata

- Rust: `description`, `license`, `repository`, `homepage` (only a dedicated site), `readme`,
  `keywords` (≤5, ≤20 chars), `categories` (crates.io slugs). (CARGO; API-GL C-METADATA)
- npm `package.json`: `repository`, `homepage`, `bugs`, `license`, `keywords`, `files`. Python
  `pyproject.toml` `[project]` `urls`, `license`, `classifiers`. AppStream metainfo for Linux
  desktop apps: homepage, bugtracker, vcs-browser, screenshots, validated with `appstreamcli
  validate`.

## 10. Sibling and organisation repositories

- Every public dependency the project owns (a submodule, a shared library) meets the same
  standard: its own community files, issue forms, CI, dependency policy and settings. A change there
  lands in its own repository, then the consumer bumps its pointer.
- An organisation `.github` repository can supply default health files to repositories without
  their own; licences cannot be defaulted.

## Maintain: recurring jobs

- Weekly: advisory scan result, Dependabot PRs (rebase a stale one; take over one that needs code
  changes on your own branch and close it with a link), new code-scanning alerts, new issues
  triaged to the project's label rules, `good first issue` supply.
- Per release: notes list security fixes and breaking changes; signatures or provenance attached;
  the changelog link resolves.
- Per new advisory against the project: a private advisory, the fix, the release, then publication
  and credit, inside the window SECURITY.md promises.
- Stale issues: close only when every acceptance criterion is verified, superseded or a duplicate;
  otherwise update the body to today's facts. Reopen one closed as completed without evidence.

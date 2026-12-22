# Publishing a private repository

Going public is one-way: anything in the history, issues, pull requests, releases or settings is
readable, cached and indexed the moment it is. Audit everything first; publish once.

1. **Inventory what will become visible**: every commit on every branch and tag (not only the tree),
   commit authors and messages, submodules, Git LFS objects, releases and their assets, issues,
   pull requests and their comments, wiki, Actions logs and artifacts, Discussions, packages.
2. **Scan the full history**, not the tip: secrets (gitleaks or trufflehog over `git log -p --all`),
   personal data (names, private e-mails, home paths, host names, machine identifiers), private
   URLs and internal hosts, customer or third-party data, files whose licence forbids publication,
   code copied from an incompatible licence. Check binary and generated files too.
3. **Decide the history** with the owner: publish as is, or a fresh public repository from a
   rewritten, cleaned history (rewrite authors to one public identity, drop or scrub the findings,
   keep the commit count where build numbers derive from it), with the old repository renamed,
   archived and kept private. A rewrite changes every hash: record the mapping and update anything
   that names old hashes or numbers.
4. **Rotate** any credential found in history before publishing, unless the owner has accepted it;
   remove secrets the public repository does not need, and move the rest behind environments.
5. **Recreate public issues** only for open, non-security work, scrubbed; security issues stay
   private (advisories). Closed pre-publication numbers can be kept as `archived` placeholders so
   references keep their meaning. Never recreate stale or closed work.
6. **Self-hosted runners**: a public repository must use hosted runners only; remove every
   self-hosted branch from workflows and any organisation variable that routes to them.
7. **Licence**: the owner picks it; add the texts, the manifest expression, the README section and
   the inbound = outbound clause; check every bundled asset's licence.
8. **Flip visibility**, then run the Audit mode at once: settings default differently for public
   repositories (secret scanning, private reporting, Actions approvals), and the community profile
   now counts.

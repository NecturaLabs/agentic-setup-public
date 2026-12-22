# Standard of done

For any agent finishing a change.

- **Done means evidence, not confidence**: the implementation is complete, the required checks ran, the changed behavior is
  verified, the docs, instruction files and memories it made stale are updated in the same change, blocking review findings
  are resolved, and every remaining limitation is reported. A performance claim needs a measurement against a baseline.
- Run the checks relevant to what changed: the lint, types and unit tests of the touched files and what imports them, and the
  integration tests of the flows the change reaches. Run more when the change reaches far (a shared module, the build,
  dependencies, config), when the repository requires it, or when I ask.
- Existing contracts stay backward compatible unless the task or repository permits a break; where consumers must move, give
  them a documented migration path.
- Finish the unit of work. If part cannot be finished, deliver the rest and say what is missing and why. Name any stub, mock
  or `TODO`; code that fakes the behavior it claims is never acceptable.
- Fix the cause at its source, to the platform's own documentation and conventions. Where the cause lies outside our reach
  (an engine or upstream bug), use the platform's supported extension point, say so in the code and the report, and never
  patch output to pass a check.
- Practices audit (only with the `practices-audit-check.py` hook): a project may keep `docs/playbook/practices-audit.md`, a
  table of its areas, the official sources each is held to, and each area's last audit date. The hook names every area that
  is due. Record a date only when the area's gaps are closed or filed as issues.

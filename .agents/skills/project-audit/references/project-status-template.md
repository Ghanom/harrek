# PROJECT_STATUS.md template

Keep this file at the project root. Merge into an existing file; never replace what is already there.

```markdown
# Project Status

Last updated: YYYY-MM-DD HH:MM
Last audit: YYYY-MM-DD, mode: AUDIT or RECOVERY
Auditor: <name or agent>

## Summary

One or two lines on where the project stands and what is blocking progress.

## Health

| Area | Status | Notes |
| --- | --- | --- |
| Architecture and source | pass / partial / fail | |
| Missing features | | |
| Bugs | | |
| Dependencies and config | | |
| Database and API | | |
| Security | | |
| UI and UX | | |
| Testing and deployment | | |

Finding counts: critical N, high N, medium N, low N.

## Completed work

- [x] Item with evidence or commit reference (date)

## Remaining tasks

- [ ] Item, severity, smallest fix, affected files

## Blockers

- What is blocked, why, and who or what can unblock it

## Next steps

1. First action to take
2. Second action
3. Action that needs approval

## Unknowns

- Item that could not be verified and what is needed to verify it
```

## Rules for updating it

- Tick items that are verified done; do not remove them from Completed.
- Move finished remaining tasks into Completed with the evidence.
- Keep blockers current; remove a blocker only when it is truly resolved.
- Rewrite Next steps so the first line is always the next thing to do.
- In AUDIT mode, create or update only this file.

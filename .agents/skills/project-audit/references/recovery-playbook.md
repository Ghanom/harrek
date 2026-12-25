# Recovery playbook

How to resume unfinished work and fix findings safely after approval.

## Before any change

1. Confirm the user chose RECOVERY and approved the batch plan.
2. Read the current state: `git status`, recent commits, `PROJECT_STATUS.md`, open findings.
3. Read the code around the target. Ask nothing you can learn from the code.
4. Check whether an earlier attempt exists: half-written files, uncommitted diff, a branch, a saved status note. Never discard it; build on it or report why it cannot be used.
5. Define the batch: one goal, the files it touches, the check that proves it works.

## How to make a batch

- Smallest correct change. Follow the project's existing patterns and naming.
- Do not reformat or refactor unrelated code in the same batch.
- Do not delete files or overwrite existing work. When a file must change, edit the needed part and keep the rest.
- Add or update a test when the project has tests and the change can be tested.
- Run the project's checks after the change: type check, lint, tests, build.
- If a check fails for reasons outside the batch, say so and keep going; do not mask it.

## When a batch grows

Stop when the change needs a new decision, touches a public contract, needs a paid service, or takes far longer than expected. Explain the situation and ask. Do not push through on assumptions.

## After each batch

1. Verify the original problem is gone by repeating the check that found it.
2. Update `PROJECT_STATUS.md`: move items from remaining to completed, refresh blockers and next steps.
3. Report briefly: what changed, evidence, what remains, and the next batch to approve.

## Resuming interrupted work

- Rebuild the state from files, git history and status notes before acting.
- Identify the exact stopping point and the last known working result.
- Complete the smallest missing piece first, then verify before continuing.
- If the previous direction was wrong, say so with evidence and propose the corrected path instead of layering fixes.

## Safety

- Never run migrations, deploys, pushes, deletes or data changes without explicit approval for that batch.
- Keep secrets out of logs and reports.
- If something cannot be undone, pause and confirm first.

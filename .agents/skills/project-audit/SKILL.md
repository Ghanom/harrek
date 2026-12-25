---
name: project-audit
description: Complete project auditing, gap analysis, recovery and implementation. Use when asked to audit, review, inspect, assess or take over an existing project, find what is missing or broken, check security, dependencies, database, API, UI, tests and deployment readiness, resume unfinished work, or produce a PROJECT_STATUS.md report. Works on any codebase and supports two modes, AUDIT (read-only) and RECOVERY (fix and implement after approval).
---

# Project Audit

Audit any project from evidence, then either report or recover it. Work from what the code and commands actually show, never from guesses or from what a README claims.

## Modes

Pick the mode at the start and say it out loud.

- **AUDIT** is the default. Read-only. Inspect, run safe checks, write the report and `PROJECT_STATUS.md`. Change no source file, no config, no dependency, no data.
- **RECOVERY** runs only after the user explicitly approves it. Resume incomplete work, fix bugs and implement missing features listed in the report.

If the user asks for an audit, start in AUDIT. When the report is ready, offer RECOVERY and wait for a yes. Never slide from AUDIT into RECOVERY on your own.

## Hard rules

1. Never delete existing files and never overwrite existing project work. Read before writing. Edit with targeted changes; keep unrelated code, comments, formatting and history as they are.
2. Record findings with evidence: the file and line, or the command and its output. Mark anything unverified as "not verified" and say why.
3. Do not run anything destructive or that talks to production: no `rm`, no migrations, no deploys, no pushes, no data writes, no installs of new packages during AUDIT.
4. Secrets stay out of reports. Name the variable or file, never print the value. If a real secret is committed or exposed, flag it as critical and recommend rotation.
5. `PROJECT_STATUS.md` belongs to the project. Merge into it; never wipe what already holds. Use the template in `references/project-status-template.md`.
6. Recovery is one approved batch at a time. Make changes, verify them, update `PROJECT_STATUS.md`, report, then ask before the next batch.
7. Follow the project's own conventions first: README, AGENTS.md, CLAUDE.md, its lint/format/test scripts.
8. Do not audit or modify anything outside the agreed scope.

## Step 1: Map the project

Read the top level before anything else.

- File tree, ignoring `node_modules`, `.git`, build output, caches.
- `README`, `AGENTS.md`, `CLAUDE.md`, `package.json`, lockfiles, `pyproject.toml`, `requirements.txt`, `Dockerfile`, `docker-compose.yml`, CI workflows, `.env.example`, `.gitignore`, infra and deploy config.
- `git log --oneline -20` and `git status` to see recent work, uncommitted changes and where work stopped.
- Run the project's own checks when they are safe and offline-friendly: type check, lint, tests, build. Note the exact command and outcome.

## Step 2: Inspect the eight areas

Cover every area in `TESTS.md` and write a finding for each. Supporting procedures live in `references/`.

1. **Architecture and source code**: entry points, module boundaries, dead code, duplicated logic, oversized files, error handling, naming, types, obvious performance traps.
2. **Missing and incomplete features**: compare the README, docs, UI labels, TODOs and issues against what the code really does. List each gap as missing, partial or stubbed.
3. **Bugs and broken functionality**: trace the main user flows end to end. Find crashes, wrong states, unhandled errors, broken links, silent failures, logic errors and edge cases.
4. **Dependencies and configuration**: outdated or unused packages, missing lockfile, version conflicts, unpinned versions, missing or undocumented environment variables, unsafe defaults.
5. **Database and API integrations**: schema and migrations, indexes, queries, connection handling, input validation, auth, rate limits, retries, timeouts, error shapes, versioning and contracts with external services.
6. **Security vulnerabilities**: injection, auth and authorization gaps, exposed secrets and keys, XSS, CSRF, SSRF, unsafe HTML, missing validation, permissive CORS, open storage and debug endpoints. See `references/security-audit.md`.
7. **UI and UX and responsiveness**: layout at phone, tablet and desktop widths, overflow, contrast, focus and keyboard use, loading and empty and error states, RTL and Arabic text, mobile touch targets, accessibility basics. See `references/frontend-audit.md`.
8. **Testing and deployment readiness**: tests present and passing, coverage of critical paths, CI status, build reproducibility, rollback path, monitoring and logs, health checks, backup, and whether deploy steps match the docs.

## Step 3: Rank the findings

Give every finding a severity and a confidence.

- **Critical**: data loss, security breach, or the product cannot run or cannot be deployed.
- **High**: a main flow is broken, or a requirement is missing.
- **Medium**: a real bug with a workaround, or a meaningful gap.
- **Low**: polish, cleanup, docs, minor risk.

Confidence is **confirmed** (seen in code or reproduced), **likely** (strong evidence, not reproduced) or **unknown** (needs access or a decision).

## Step 4: Write the report

Give the report in this order: what the project is and how it runs, one-paragraph verdict, health table per area (pass, partial, fail), ranked findings with evidence and the smallest fix for each, a gap list, quick wins, risks and unknowns, then the proposed RECOVERY batches.

Then update `PROJECT_STATUS.md` in the project root with: completed work, remaining tasks, blockers and next steps. Include the audit date, the mode used, and the counts by severity.

## Step 5: RECOVERY, only after approval

1. Turn the findings into small batches. Each batch has one goal, touches the fewest files, and has a way to verify it.
2. Show the batch plan and get a yes before each batch.
3. For each batch: read the relevant code first, make the smallest correct change, follow the existing style, run the project's checks, and confirm the original problem is gone.
4. Update `PROJECT_STATUS.md` after each batch: move finished items to completed work, keep the rest, refresh blockers and next steps.
5. If a fix grows beyond the batch, stop, explain, and ask before continuing.
6. Never revert or rewrite someone else's work to make a check pass. Report the conflict instead.

## References

- `references/audit-procedures.md`: how to inspect each area and what commands are safe.
- `references/security-audit.md`: security checks and how to report a vulnerability.
- `references/frontend-audit.md`: UI, responsive, accessibility and RTL checks.
- `references/recovery-playbook.md`: how to resume interrupted work and run recovery batches.
- `references/project-status-template.md`: the shape of `PROJECT_STATUS.md`.
- `TESTS.md`: the full checklist to run and fill in.

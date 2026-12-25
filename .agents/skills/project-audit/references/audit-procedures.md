# Audit procedures

How to inspect each area and which commands are safe in AUDIT mode.

## Ground rules

- Read-only commands only. Safe examples: `ls`, `find`, `git status`, `git log`, `git diff`, `npm ls`, `npm run lint`, `npm run test`, type check, production build into ignored output, `grep`.
- Ask before anything that writes outside build output, installs packages, touches a remote service, changes data, deploys, pushes or deletes.
- Never paste secret values. Quote a variable name or a masked fragment only.
- Read files before judging them. A file name or a README does not prove behavior.
- Record the exact command and a short output snippet for every conclusion.
- When something cannot be checked, write `not verified` and what access would be needed.

## 1. Architecture and source code

1. List the tree with `find . -path ./node_modules -prune -o -path ./.git -prune -o -type f -print | head -200` or the project tooling equivalent.
2. Read every manifest, the README and any agent docs.
3. Trace each entry point to the code it calls: routes, handlers, workers, jobs, CLI commands.
4. Check import direction between layers; note cycles and direct cross-layer imports.
5. Look for duplicated logic by repeated patterns: the same validation, the same fetch wrapper, copied components.
6. Flag files over roughly 500 lines or functions that do several jobs, with a concrete split.
7. Check error handling on every async call, handler and background task.
8. List hard-coded URLs, IDs, numbers and paths that belong in config.

## 2. Missing and incomplete features

1. Build a feature list from README, docs, landing page text, UI labels and navigation.
2. For each feature, find the code path and the call sites. Mark present, partial, stubbed or missing.
3. Collect markers: `grep -rn "TODO\|FIXME\|HACK\|XXX\|coming soon\|not implemented" --exclude-dir=node_modules --exclude-dir=.git .`
4. Check every button, link and menu item for a working target.
5. Check shipped UI for placeholder text, lorem ipsum and sample data.
6. Compare claimed languages and regions against actual translations.

## 3. Bugs and broken functionality

1. List the main flows a real user performs, then follow each through UI, API and data.
2. Run the app or its tests when it is safe. Otherwise read the code path closely and mark confidence.
3. For each suspected bug, write steps to reproduce, expected result and actual result.
4. Test boundary inputs: empty, very long, special characters, Arabic text, missing file, wrong type.
5. Check failure paths: timeout, non-2xx response, offline, malformed payload, quota exceeded.
6. Check state handling: resets on navigation, stale closures, race between two requests, retries that duplicate work.

## 4. Dependencies and configuration

1. Read every manifest and lockfile presence.
2. Run `npm ls --depth=0` or the language equivalent; record warnings and unmet peers.
3. Run the audit tool for the ecosystem: `npm audit --omit=dev`, `pip-audit`, `cargo audit`. Do not auto-fix.
4. Find unused dependencies by comparing manifest entries to imports.
5. List variables read through the environment and compare with `.env.example` and deploy config.
6. Check the app's behavior when a required variable is missing.
7. Check runtime version pins: engines, `.nvmrc`, Dockerfile, CI matrix.

## 5. Database and API integrations

1. Find the schema, migrations and every query call site.
2. Check that migrations are ordered, complete and match the schema.
3. Check indexes against filters, joins and sort orders used in code.
4. Check parameterization and any string-built query.
5. Check timeouts, retries, connection reuse and error mapping on every external call.
6. Check how keys are loaded and whether any client code receives them.
7. Check request validation on the boundary and response parsing on the way back.
8. Check storage and database rules for who can read and write.

## 6. Security

Follow `references/security-audit.md`.

## 7. UI and UX

Follow `references/frontend-audit.md`.

## 8. Testing and deployment readiness

1. Run the test suite and record counts, failures and duration.
2. Map critical flows to tests; list flows without tests.
3. Read CI workflows: triggers, steps, required secrets, and the last run status if reachable.
4. Check that build works from a clean checkout in an ignored output folder.
5. Compare documented deploy steps with real config and scripts.
6. Check health endpoints, logging, monitoring and rollback notes.
7. Write a short post-deploy smoke test list.

## Scoring the health table

Use one row per area: architecture, features, bugs, dependencies, data and API, security, UI and UX, testing and deployment.

- `pass`: no critical or high finding.
- `partial`: high findings exist but the area works.
- `fail`: critical finding, or the area blocks use or deploy.

## Writing the report

Order findings by severity, then by confidence. Each finding states: title, area, severity, confidence, evidence, impact, smallest fix, and effort. Keep it short enough to act on. End with proposed recovery batches, one goal each.

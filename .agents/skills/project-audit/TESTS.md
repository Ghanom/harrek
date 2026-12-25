# Project audit checklist

Use this checklist in AUDIT mode. Mark each line `pass`, `partial`, `fail`, `not verified` or `n/a`, and attach evidence to every `fail` and `partial`. In RECOVERY mode, re-run the affected lines after each batch and record the result.

Evidence is a file with line numbers, a command with its output, or a screenshot. No evidence means `not verified`.

## 0. Preparation

- [ ] Audit scope agreed: whole project or named folders, and the mode (AUDIT first).
- [ ] File tree mapped, generated folders excluded.
- [ ] README, AGENTS.md, CLAUDE.md and docs read.
- [ ] Package manifests and lockfiles listed.
- [ ] CI workflows, Docker files and deploy config listed.
- [ ] `.env.example` and config templates compared with the variables actually used in code.
- [ ] `git status` and recent `git log` checked for unfinished work.
- [ ] Safe baseline checks run: type check, lint, tests, build.
- [ ] No secrets printed or copied into notes.

## 1. Architecture and source code

- [ ] Entry points identified for each runtime: web, server, worker, CLI, jobs.
- [ ] Module boundaries are clear and layers do not import each other in cycles.
- [ ] No duplicated logic that will drift out of sync.
- [ ] Oversized files and functions flagged with a suggested split.
- [ ] Dead code, unused exports and commented-out blocks listed.
- [ ] Error handling exists on every async path and external call.
- [ ] Failures are logged with enough context and without secrets.
- [ ] Types and interfaces are consistent; unsafe casts and `any` are flagged.
- [ ] Hard-coded values that should be config or constants are listed.
- [ ] Performance traps flagged: loops over large data, repeated IO, missing pagination, blocking calls.

## 2. Missing and incomplete features

- [ ] Every feature promised in README, docs and UI is located in code.
- [ ] Each feature marked present, partial, stubbed or missing.
- [ ] TODO, FIXME, HACK and "coming soon" markers collected with file and line.
- [ ] Buttons, links and menu items that lead nowhere are listed.
- [ ] Error messages shown to users are real messages, not placeholders.
- [ ] Unused endpoints and UI paths listed.
- [ ] Localization and Arabic/French/English coverage checked where the product claims it.

## 3. Bugs and broken functionality

- [ ] Main user flows traced end to end and each result recorded.
- [ ] Crashes, unhandled rejections and broken error paths found.
- [ ] Logic errors found: wrong conditions, off-by-one, wrong units, wrong defaults.
- [ ] State bugs found: stale state, race conditions, missing resets.
- [ ] Input validation checked on the server, not only the client.
- [ ] Edge cases tested: empty input, very long input, special characters, RTL text, missing files.
- [ ] Network failures handled: timeout, retry, offline, non-2xx responses.
- [ ] Every reproduced bug has steps to reproduce and expected vs actual.

## 4. Dependencies and configuration

- [ ] Lockfile present and consistent with the manifest.
- [ ] Outdated, deprecated and unused packages listed.
- [ ] Version conflicts and peer dependency warnings recorded.
- [ ] Install from a clean state checked or noted as not verified.
- [ ] Environment variables documented, with defaults or required flags.
- [ ] App fails clearly when a required variable is missing.
- [ ] No secret values in config, examples, client bundles or the repository history.
- [ ] Runtime versions pinned and compatible with the CI and deploy environment.
- [ ] `.gitignore` covers env files, keys, build output, local data and logs.

## 5. Database and API integrations

- [ ] Data model and schema found and documented.
- [ ] Migrations exist, are ordered and match the schema.
- [ ] Indexes cover the query patterns used in code.
- [ ] Queries are parameterized and safe.
- [ ] Connection reuse, timeouts and error handling checked.
- [ ] Every external API has validation, timeout, retry policy and failure fallback.
- [ ] API keys and tokens are read from environment or secret storage only.
- [ ] Request and response shapes validated; contracts and versions documented.
- [ ] Rate limits and quotas respected by the client code.
- [ ] Storage rules checked: who can read and write what.

## 6. Security vulnerabilities

- [ ] Auth implemented on every protected route and endpoint.
- [ ] Authorization checked per object, not only per role.
- [ ] No injection: SQL, shell, template, path traversal.
- [ ] No unsafe HTML insertion; user content rendered safely.
- [ ] CSRF protection on state-changing browser requests.
- [ ] No SSRF: user-supplied URLs fetched without an allowlist.
- [ ] CORS restricted to known origins.
- [ ] Security headers present: content security policy, frame options, referrer policy.
- [ ] Secrets not exposed in client code, logs or build output.
- [ ] Sensitive endpoints need auth: debug, admin, metrics, health details.
- [ ] Passwords hashed with a current algorithm; sessions and tokens expire.
- [ ] Dependencies have no known critical advisories.
- [ ] Leaked secret plan ready: rotate first, then clean.

## 7. UI and UX and responsiveness

- [ ] Main screens captured at 360, 768 and 1280 px wide.
- [ ] No horizontal overflow or clipped text at any width.
- [ ] Tap targets are large enough on phones.
- [ ] Text contrast passes on every surface.
- [ ] Keyboard navigation reaches every control; focus is visible.
- [ ] Loading, empty, error and success states exist for every data view.
- [ ] Forms show clear, local errors and keep the user's input.
- [ ] Arabic and RTL checked: direction, punctuation, mixed numbers and Latin text.
- [ ] Images and fonts sized and loading states handled.
- [ ] Accessibility basics: labels, alt text, headings order, landmarks, language attribute.
- [ ] No placeholder text, lorem ipsum or dead links left in shipped UI.

## 8. Testing and deployment readiness

- [ ] Test suite exists and passes, or its absence is flagged.
- [ ] Critical paths have tests.
- [ ] Tests run in CI on the main branch.
- [ ] CI status and last runs checked.
- [ ] Build works from a clean checkout.
- [ ] Deploy steps documented and they match the real config.
- [ ] Environments separated: dev, preview, production.
- [ ] Missing variables or secrets named in the deploy target.
- [ ] Health check exists and is used by monitoring.
- [ ] Logs are reachable and do not contain secrets.
- [ ] Rollback path is known and written down.
- [ ] Backups or data export exist for any data store.
- [ ] Post-deploy smoke test listed.

## 9. Report and status

- [ ] Every finding has severity, confidence, evidence and the smallest fix.
- [ ] Health table filled for all eight areas.
- [ ] Gap list complete.
- [ ] Quick wins listed.
- [ ] Unknowns and access needs listed.
- [ ] `PROJECT_STATUS.md` updated with completed work, remaining tasks, blockers and next steps.
- [ ] AUDIT mode confirmed no project file was changed.

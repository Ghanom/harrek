# Security audit

Read-only checks. Report weaknesses; do not exploit them and do not run attack tools against live systems.

## What to look for

### Secrets

- Secrets in source, examples, config files, client bundles, CI logs or git history.
- Use `git log -p --all -- .env.example` and pattern scans for key shapes, never print full values.
- Client-side exposure: anything prefixed for the public bundle that carries a server key.
- Hard-coded tokens, webhook URLs with embedded secrets, default passwords.
- Report: file and line, which key type, exposure scope, and recommend rotation first, removal second.

### Authentication

- Every protected route and endpoint checks a session or token.
- Tokens verified, not just decoded; expiry enforced.
- Session cookies: httpOnly, secure, sameSite set as needed.
- Logout truly invalidates the session.
- Password reset and magic links are single-use and expire.

### Authorization

- Checks happen per object, so user A cannot read or change user B's record by changing an id.
- Admin and debug routes require an admin role.
- Server checks permissions; the client hiding a button is not a control.

### Input and injection

- Queries parameterized; no string-built SQL.
- No shell execution with user input.
- Path handling blocks `..` and absolute paths.
- Templates escape by default; no raw HTML insertion from user content.
- Validation on the server for every field, including type, length and enum.

### Web risks

- CORS limited to known origins, no wildcard with credentials.
- CSRF protection on state-changing requests.
- Security headers: content security policy, frame options, referrer policy, content type options.
- User-supplied URLs fetched by the server are allowlisted, to block SSRF.
- File uploads limited by size and type and stored outside executable paths.

### Infrastructure

- Debug, metrics, admin and health details not public.
- Error responses do not leak stack traces or internal paths.
- Rate limiting on login, signup, password reset and expensive endpoints.
- Storage and database rules reviewed for public read or write.
- TLS on every public endpoint; no mixed content.

### Dependencies

- Run the ecosystem audit tool.
- Flag known critical advisories with the package, installed version and fixed version.

## Severity guide

- Critical: secret exposed publicly, auth bypass, data readable or writable by anyone, remote code or command execution.
- High: privilege escalation, stored injection, missing auth on a sensitive action.
- Medium: missing headers, permissive CORS, weak rate limiting, verbose errors.
- Low: hardening and hygiene.

## Reporting

For each finding give: title, severity, confidence, the exact location, what an attacker could do in one sentence, and the fix in one or two steps. Never include a working exploit or a real secret value. If a live secret is found, say so first and clearly, and recommend rotating it before anything else.

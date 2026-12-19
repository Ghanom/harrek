# نشر «حرّك» للعامة مجاناً (Cloudflare + GitHub Actions)

مسار **بدون بطاقة، بدون حاسوب**. الواجهة على Cloudflare Pages (دومين خاص)، الرندر في GitHub Actions، المخرجات في GitHub Releases.

## 1. المتطلبات
- حساب GitHub (مجاني).
- حساب Cloudflare (مجاني، لا بطاقة).
- دومين خاص (أو subdomain) مع DNS على Cloudflare.
- قرار: **اجعل المستودع عمومياً** (public) — يمنح 50,000 دقيقة GitHub Actions/شهر (بدلاً من 2,000) وروابط تحميل عامة. (المفاتيح تبقى في Secrets فقط.)

## 2. جعل المستودع عمومياً (اختياري لكن موصى)
Settings → Danger Zone → Change visibility → Public. (لا توجد أسرار في الكود؛ المفاتيح في Actions secrets.)

## 3. GitHub Secrets / Variables
Repository → Settings → Secrets and variables → Actions.

**Secrets:**
- `OPENROUTER_API_KEY` = مفتاحك (sk-or-...)
- `CALLBACK_SECRET` = سلسلة عشوائية (openssl rand -hex 32)

**Variables:**
- `OPENROUTER_MODEL` = meta/muse-ember-1.1:free
- `OPENROUTER_FALLBACK_MODEL` = z-ai/glm-5.3:free
- `OPENROUTER_FALLBACK_MODELS` = (اختياري)
- `HARREK_VOICE` = ar-DZ-IsmaelNeural
- `CALLBACK_URL` = https://<your-domain> (رابط Worker، لاحقاً)

## 4. Cloudflare Pages (الواجهة)
1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. اختر repo `Ghanom/harrek`.
3. Build settings:
   - Framework preset: None
   - Build command: (leave empty)
   - Build output directory: `video-tools/public`  (أو `public` إن كان repo root = video-tools)
   - Root directory: `video-tools` (إن كان repo يحتوي video-tools/)
4. Deploy.
5. Pages → Custom domains → Add → yourdomain.com (أو subdomain). Cloudflare sets DNS automatically (since DNS on Cloudflare).

## 5. Cloudflare Worker (API)
1. Workers & Pages → Create → Worker → paste `deploy/cloudflare-worker.js`.
2. Settings → Variables:
   - `GITHUB_OWNER` = Ghanom
   - `GITHUB_REPO` = harrek
   - `WORKFLOW_FILE` = render.yml
   - `OPENROUTER_MODEL` = meta/muse-ember-1.1:free
   - `OPENROUTER_FALLBACK_MODEL` = z-ai/glm-5.3:free
3. Settings → Secrets:
   - `GITHUB_TOKEN` = PAT (classic) with scopes `repo`, `workflow`
   - `CALLBACK_SECRET` = same as GitHub secret
4. Settings → Bindings → KV Namespace → create `JOBS` → bind as `JOBS`.
5. Worker → Triggers → Routes:
   - `yourdomain.com/api/*` → this worker
   - `yourdomain.com/media/*` → this worker
6. Update GitHub variable `CALLBACK_URL` = `https://yourdomain.com`.

## 6. GitHub PAT
GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token → scopes: `repo`, `workflow`. انسخه في Cloudflare secret `GITHUB_TOKEN`.

## 7. كيف يتابع المتصفح حالة الطلب
1. المستخدم يرسل POST /api/jobs → Worker يُنشئ jobId، يحفظ في KV (status: queued)، يُطلق workflow_dispatch.
2. المتصفح يطلب GET /api/jobs/:id كل 1.2s.
3. Worker يقرأ KV + (إن كان queued/running) يسأل GitHub Actions API عن حالة run (queued/in_progress/completed).
4. عند completion: status=done، Worker يُعيد توجيه /media/:id/final.mp4 → GitHub Release asset.
5. Runner (Actions) يُرسل callback (POST /api/jobs/:id/status) مع progress تفصيلي (steps) → Worker يحفظ في KV. (إن فشل callback، يبقى status coarse من Actions.)

## 8. Rate limiting / الحدود
- Worker: 1 مهمة لكل IP كل 5 دقائق (KV counter, TTL 300s).
- GitHub Actions: 50,000 min/شهر (public repo). كل render ~5–12 min → ~4,000–10,000 video/شهر.
- Max job: 30 min (timeout-minutes: 30).
- Cloudflare Workers: 100,000 req/يوم (free).
- Cloudflare Pages: 500 build/شهر.
- KV: 100,000 read/يوم، 1,000 write/يوم (status updates).
- OpenRouter: حدود الموديلات المجانية (rate limits).
- Render time المتوقع: 4–12 min (15s ≈4min، 60s ≈10–12min).
- حجم MP4: ~5–20 MB (GitHub Release asset limit 2GB).

## 9. الحدود الحقيقية
- لا auto-editor على runner (pip install best-effort؛ غالباً لا يثبت) → autoEditor=false افتراضياً.
- لا رفع فيديو مرجعي (multipart) في وضع serverless → references نصية فقط.
- Brand (بروفايل) يُحفظ في KV (global، shared across users) — في وضع serverless كل المستخدمين يشاركون brand واحد. (في self-hosted، brand per-instance.)
- لا streaming/progress real-time except polling (1.2s).
- GitHub Actions runner = 2 vCPU / 7GB RAM / 14GB disk — enough for 4GB-tested app, but tight for 60s 1080p; keep durations ≤60s.

## 10. كيف يستعمل الناس الرابط
- افتح https://yourdomain.com
- اكتب وصف الفيديو → اختر duration/aspect/style → "أنشئ الفيديو"
- انتظر 4–12 min (صفحة التقدم تُحدّث تلقائياً)
- عند completion: video player + زر "تحميل MP4" (رابط GitHub Release).

## 11. استكشاف الأخطاء
- `trigger failed: 404` → تحقق GITHUB_OWNER/REPO/WORKFLOW_FILE في Worker.
- `trigger failed: 403` → PAT lacks `workflow` scope.
- Job stays "queued" forever → Actions disabled in repo, or concurrency stuck. Check Actions tab.
- `/media/...` returns 404 → repo private (release assets private). Make repo public, or use a separate public releases repo.
- OpenRouter 429 → free model rate-limited; retry or change model via vars.

## 12. ما لم أختبره (أنا)
- نشر Cloudflare Pages/Worker (no account in this env).
- GitHub Actions run فعلي (no runner here).
- Release upload (no token here).
- Custom domain wiring.
- Browser polling against Worker.

تم التحقق محلياً: syntax (node --check) للـ worker? (Workers runtime differs; verified JS syntax via node --check on a copy where `export default` is valid ESM). run-job.mjs syntax. workflow YAML via js-yaml. frontend relative URLs unchanged.

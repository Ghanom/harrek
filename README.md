# حرّك (Harrek) — استوديو Motion Graphics بالوكلاء

**MVP محلي**: العميل يكتب وصف الفيديو، والمنصة تكتب الـ Storyboard، تولّد تعليقاً صوتياً عربياً، ترندر المشاهد بـ **HyperFrames** (HTML + GSAP) و **Remotion** (React)، ثم تدمجها بـ **FFmpeg** وتفحص الناتج ذاتياً حتى يخرج **MP4 عمودي جاهز** (1080×1920 · 30fps) بصوت عربي وسابتايتل محروق.

- الهوية: «حرّك» (Harrek) · شعار مكعب 3D بثلاثة ألوان وفي وسطه `</>` · خلفية `#060913` · سماوي `#22D3EE` · بنفسجي `#8B5CF6` · برتقالي `#FB923C`.
- النبرة: دارجة جزائرية بيضاء في الهوك والنتيجة، وفصحى مبسطة في الشرح.
- المستودع: [Ghanom/harrek](https://github.com/Ghanom/harrek) (خاص). كل ملفات التطبيق في جذر المستودع مباشرة.
- ملاحظة: بُني كل شيء من الصفر لهذا الـ MVP (HyperFrames + Remotion + سكربتات رندر + edge-tts + SRT + مونتاج FFmpeg).

---

## 1. التشغيل السريع

```bash
npm install                      # الحزم: express, multer, hyperframes, remotion, @remotion/*, gsap, ffmpeg-static, ffprobe-static, sharp
pip install --user --break-system-packages edge-tts        # التعليق الصوتي العربي (Python 3.10+)
# اختياري: قص الصمت
pip install --user --break-system-packages auto-editor

# مرة واحدة على هذا الجهاز (بيئة بلا root وبلا ffmpeg نظامي):
bash scripts/setup-chrome-libs.sh      # يستخرج مكتبات Chrome إلى .sysroot/ (بدون sudo)
npx hyperframes browser ensure         # متصفح HyperFrames
npx remotion browser ensure            # متصفح Remotion
node scripts/make-brand-assets.mjs     # يولّد brand/logo.png و brand/avatar.png

cp .env.example .env                   # ثم ضع مفتاح OpenRouter داخل .env (انظر §2)
npm run doctor                         # فحص الأدوات والمتصفحات والخطوط والمزوّد
npm start                              # http://localhost:3001
```

- `ffmpeg`/`ffprobe`: يأتيان من `ffmpeg-static` و `ffprobe-static` ويُربطان في `.bin/` (يُضاف تلقائياً إلى `PATH` لكل أوامر الرندر).
- الخطوط: `assets/fonts/` فيها **Tajawal** و **Cairo** (رخصة OFL من Google Fonts). الخادم يكتب `.fonts.conf` محلياً ويوجّه Chrome/libass إليها، لأن الجهاز بلا خطوط نظامية.
- الخادم يعمل على المنفذ `3001` (متغير `PORT`) وعلى `0.0.0.0`.

### التشغيل بـ Docker (ARM64 / AMD64)

```bash
cp .env.example .env                   # ضع OPENROUTER_API_KEY داخل .env
docker compose up -d --build
docker compose ps
curl -s localhost:3001/api/health
```

- الصورة (`Dockerfile`) مبنية على `node:24-bookworm-slim` وتضم: ffmpeg/ffprobe من Debian (libx264 + libass للسابتايتل العربي)، Chromium (يستعمله HyperFrames وRemotion عبر `HYPERFRAMES_BROWSER_PATH` و`HARREK_BROWSER_PATH`)، Python مع edge-tts (وauto-editor اختيارياً إن توفر)، وخطوط `assets/fonts/`. تعمل على **linux/arm64** (Oracle Cloud Ampere A1) و**linux/amd64**.
- `.env` و`node_modules` و`data/` مستثناة من الصورة (`.dockerignore`). البيانات الدائمة في volume `./data:/app/data` (`data/jobs/`، `data/references/`، `data/brand.json`).
- HEALTHCHECK على `/api/health` و`restart: unless-stopped`.
- دليل النشر الكامل على **Oracle Cloud Always Free (Ampere A1 · 2 OCPU / 12GB · Ubuntu 24.04)** مع HTTPS وBasic Auth والنسخ الاحتياطي: [deploy/oracle-cloud.md](deploy/oracle-cloud.md).

### النشر للعامة (مجاني، بلا بطاقة، دومين خاص): Cloudflare Pages + GitHub Actions

- **الواجهة** على Cloudflare Pages (مجاني، دومين خاص، لا بطاقة).
- **الـ API** على Cloudflare Worker (مجاني، 100k req/يوم) — يُطلِق GitHub Actions ويتابع الحالة.
- **الرندر** في GitHub Actions (50,000 min/شهر إن كان المستودع public) — ffmpeg + Chromium + edge-tts.
- **المخرجات** في GitHub Releases (رابط تحميل عام).
- **الحدود**: 1 مهمة/IP/5min، render ~4–12 min، max 30 min/job، 2 vCPU/7GB RAM.
- دليل خطوة بخطوة (من الهاتف): [deploy/cloudflare.md](deploy/cloudflare.md).
- ملفات: `deploy/cloudflare-worker.js`, `.github/workflows/render.yml`, `scripts/run-job.mjs`.

### التشغيل على GitHub Codespaces (مجاني، بلا بطاقة، رابط عام للهاتف)

```bash
# في Codespace: فتح repo → Code → Codespaces → Create codespace on main
# الحاوية تُبنى من Dockerfile (Node 24 + ffmpeg + Chromium + edge-tts).
cp .env.example .env   # ضع OPENROUTER_API_KEY (اختياري)
# Ports panel → 3001 → Public → انسخ Forwarded Address → افتحه من الهاتف
```

- **الرام**: 8–16 GB (حسب machine). **المنفذ**: 3001 (Public).
- **النوم**: Codespace يتوقف بعد 30–240 دقيقة خمول. لمنع النوم: راجع [deploy/codespaces.md](deploy/codespaces.md) (Idle timeout 240min + cron خارجي: cron-job.org / GitHub Actions / UptimeRobot).
- **القيود**: 120 ساعة/شهر (2-core). wake-up ≈ 1–2 دقيقة. للنشر الدائم راجع [deploy/oracle-cloud.md](deploy/oracle-cloud.md).

## 2. مفتاح OpenRouter (العقل)

1. أنشئ مفتاحاً من [OpenRouter](https://openrouter.ai/keys).
2. انسخ `.env.example` إلى `.env` (الملف `.env` مستثنى في `.gitignore` ولا يُرفع أبداً).
3. ضع المفتاح في السطر `OPENROUTER_API_KEY=...` فقط. **لا يوجد أي مفتاح داخل الكود**، والكود يقرأ `process.env` ثم `.env`.
4. الموديلات (قابلة للتغيير من `.env`):
   - `OPENROUTER_MODEL=meta/muse-ember-1.1:free` (الافتراضي)
   - `OPENROUTER_FALLBACK_MODEL=z-ai/glm-5.3:free` (يُجرَّب تلقائياً إذا فشل الأول: 404/429/شبكة/JSON غير صالح)
   - `OPENROUTER_FALLBACK_MODELS=` (اختياري: بدائل إضافية مفصولة بفواصل تُجرَّب بعد الاثنين أعلاه)
   - بديل مدمج أخير يُجرَّب تلقائياً: `nvidia/nemotron-3-ultra-550b-a55b:free` (آخر خيار إن فشل ما سبقه)
   - `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`
5. أعد تشغيل الخادم. ستتحول الشارة في الواجهة إلى «OpenRouter متصل».

**كيف يعمل العقل** (`server/brain/`):
- استدعاء `POST {base}/chat/completions` بصيغة متوافقة مع OpenAI، مع `response_format: {type: "json_object"}`.
- الـ prompt (`prompt.mjs`) يحدد مخطط JSON الصارم، كتالوج القوالب وحدود الأحرف، عدد الكلمات المسموح في التعليق الصوتي (`floor(المدة × 11.5)` حرف)، واستعمال المحرّكين معاً.
- **تحقق Schema** (`schema.mjs`): تطبيع (توقيت بإطارات كاملة تجمع للمدة المطلوبة بالضبط، فرض `tool` من خريطة القوالب) ثم تحقق صارم. عند الفشل تُرسل للموديل رسالة تصحيح بأخطاء المحدد، **بحد أقصى محاولتين إضافيتين** (3 استدعاءات كحد أقصى).
- إذا لم يوجد مفتاح: يعمل **مزوّد وهمي (mock)** بـ Storyboard تجريبي كامل لـ «حرّك» (15/30/45 ثانية)، والواجهة تعرض رسالة أنه يحتاج مفتاح OpenRouter.
- إذا كان المفتاح موجوداً لكن فشلت كل المحاولات: يتحول المشروع تلقائياً إلى الـ mock مع رسالة واضحة في المهمة (`notice`).

## 3. خط الإنتاج وحلقة الوكيل مع الفحص الذاتي

```
plan (Storyboard) → voice (edge-tts + SRT/ASS) → build (كود المشاهد من القوالب)
   → render (HyperFrames ثم Remotion، مشهداً مشهداً) → edit (FFmpeg: xfade + حرق السابتايتل + مزج الصوت + loudnorm + mux)
   → check (فحوصات آلية) → إن نجحت: deliver ✅ / إن فشلت: رسالة تصحيح للعقل ← إعادة توليد (محاولتان إضافيتان كحد أقصى)
```

- **الفحوصات الآلية** (`server/pipeline/checks.mjs`) — 15 فحصاً:
  المدة (±0.45s) · المقاس · الـ fps · الترميز (h264/yuv420p) · وجود مسار الصوت · مستوى الصوت (هدف `-15 LUFS ± 2`) · True Peak (≤ -1 dBTP) · وجود SRT وعدد مقاطعه · تغطية السابتايتل · السابتايتل المحروق (ASS) · إطارات سوداء (blackdetect ≥ 0.5s) · إطارات فارغة/مسطحة (12 إطار عيّنة + sharp) · حدود النص ومنع الخروج · استخدام المحرّكين معاً · رندر كل المشاهد.
- **التصحيح**: عند فشل أي فحص تُسجَّل أسبابه وتُرسل إلى الموديل (`revisePrompt`) مع الـ Storyboard السابق. في وضع mock (أو إذا فشلت مراجعة الموديل) يُصلَح الـ Storyboard آلياً (`repairStoryboard`: تقصير النصوص، ضبط القوالب، إلخ). الحد الأقصى: **3 محاولات كاملة** (أساسية + 2 إعادات).
- **النجاح**: يُسجَّل `attempts` و `checks.json` مع كل مهمة، وتُعرض الخطوات والأخطاء في الواجهة خطوة بخطوة.

## 4. المحرّك: مكتبة القوالب وخريطة الأدوات

| القالب | المحرك | الدور | الوصف |
| --- | --- | --- | --- |
| `hook_cube` | **HyperFrames** (`library/hf/hook_cube.html`) | hook | مكعب 3D يدور وسط الشاشة (ألوان العلامة + `</>`) مع عنوان وشارة |
| `kinetic_text` | **HyperFrames** (`library/hf/kinetic_text.html`) | problem / statement | تايبوغرافي عربي حركي كلمة كلمة (RTL) مع إبراز الكلمات بين `*...*` |
| `quote_card` | **HyperFrames** (`library/hf/quote_card.html`) | proof / result | كارت زجاجي بحدّ متدرّج واقتباس وخط متحرك |
| `cards_3d` | **Remotion** (`remotion/templates/Cards3D.tsx`) | feature / solution | كاروسيل كروت 3D يدور في منظور (3–4 كروت) |
| `feature_grid` | **Remotion** (`remotion/templates/FeatureGrid.tsx`) | feature | شبكة 2×2 كروت مرقّمة بظهور spring |
| `stat_counter` | **Remotion** (`remotion/templates/StatCounter.tsx`) | proof / result | عداد أرقام داخل حلقة متوهجة |
| `result_cta` | **Remotion** (`remotion/templates/ResultCTA.tsx`) | cta | مكعب العلامة + النتيجة + زر CTA نابض + `@harrek.motion` |

- الخريطة في `server/pipeline/templates.mjs` (`TEMPLATES` + `engineOf`). أي مشهد يُوجَّه تلقائياً لمحرّكه حسب القالب، والـ Storyboard يجب أن يستعمل المحرّكين معاً.
- **HyperFrames**: يُولَّد لكل مشهد HTML مستقل (GSAP محلي + الخطوط) من القالب ويُرندر بـ `hyperframes render --fps 30 --crf 17 --workers 1 --low-memory-mode`.
- **Remotion**: حزمة واحدة (`@remotion/bundler`) ثم رندر كل مشاهد Remotion في عملية منفصلة (`server/pipeline/remotion-render.mjs`).
- **FFmpeg**: `settb=1/30` لتوحيد الوقت ثم `xfade` (fade/slide/zoom/wipe) بين كل مشهدين. مدة كل مشهد بعد الأول تُرندر بـ `+transitionDuration` حتى تساوي المدة النهائية المطلوبة بالضبط.
- تحويلات الـ JSON إلى «كود»: كل مشهد يُكتب فعلياً كملف composition (HTML لـ HyperFrames، props لـ Remotion) في `data/jobs/<id>/build/` مع `manifest.json`.

## 5. الجودة والإخراج

- **Contact sheet**: `contact-sheet.jpg` (24 إطار، 6×4) لكل مهمة + `poster.jpg`.
- **الصوت** (للمشتركين مثلاً): `-15 LUFS` عبر `loudnorm` على مرحلتين (قياس ثم تصحيح خطي) + `alimiter`. موسيقى خلفية مولّدة بـ FFmpeg (`aevalsrc`: باد + نبض على الـ BPM) بمستوى منخفض تحت الصوت.
- **السابتايتل**: توقيت الكلمات من أحداث `WordBoundary` في edge-tts → تجميع في مقاطع قصيرة (≤ 4 كلمات، سطران) → `subtitles.srt` + `subtitles.ass` (Tajawal عريض، حدود داكنة، `MarginV≈18.5%` بعيداً عن واجهة ريلز) ويُحرق بـ `libass`.
- **auto-editor**: مثبّت ويعمل (`auto-editor --version` → 31.12.0). عند تفعيل خيار «قصّ الصمت» يُطبَّق على كل مقطع تعليق صوتي قبل المزج مع إزاحة تقديرية لتوقيت الكلمات، وإن فشل يُتجاهل مع تنبيه.
- **WhisperX**: **غير مثبّت** (يحتاج PyTorch وحجماً كبيراً على جهاز 4GB RAM). البديل الحالي: توقيت الكلمات الدقيق من edge-tts. التكامل مع WhisperX موثّق كمرحلة تالية.
- **مكوّنات قابلة لإعادة الاستخدام**: `remotion/components.tsx` (Backdrop, Cube3D, Chip, BrandRow, fitSize...) و`library/hf/*.html`.

## 6. الهوية وإعادة التوليد من مرجع

- **Brand kit**: `brand/harrek.brandkit.json` (leurs، خطوط، صوت، قواعد) + شعارات `brand/logo.svg|png` و`brand/avatar.svg|png`. قابل للتعديل من صفحة «العلامة والتوصيف» (يُحفظ في `data/brand.json`).
- **Motion.md**: يُولَّد مع كل مهمة (`motion.md`): الهوية، الفكرة، جدول ترتيب المشاهد (البداية/المدة/الإطارات/الدور/القالب/المحرك/الانتقال)، التوقيت، الانتقالات، الصوت، القواعد، معايير المراجعة — بصيغة مستوحاة من Motion.md في OpenMotion (مكتوبة من الصفر).
- **المرجع**: حقل وصف نصي + إمكانية رفع فيديو مرجعي (MP4/MOV/WebM حتى 60MB)؛ يُفحص بـ ffprobe ويُستخرج له contact sheet (6 إطارات) ويُحفظ في `data/references/` ويُدرج وصفه في prompt العقل وفي صفحة العلامة. لا يوجد تحليل بصري آلي للفيديو المرجعي (الوصف النصي هو الذي يوجّه الأسلوب).

## 7. الواجهة والـ API

- `/` — **الاستوديو**: Brief، المدة (15/30/45)، المقاس، الأسلوب، 4 ألوان، تبديلات (صوت/سابتايتل/موسيقى/قص الصمت)، CTA، مرجع، زر «أنشئ الفيديو»، شريط تقدم وحالة كل خطوة، المشاهد (HyperFrames/Remotion)، الفحوصات، الفيديو، التحميلات، contact sheet، Storyboard و Motion.md.
- `/?tab=library` — **المكتبة**: المهام السابقة مع الملصق، التحميل، contact sheet، و«إعادة الاستخدام» (يملأ النموذج).
- `/?tab=brand` — **العلامة والتوصيف**: تعديل البروفايل والمراجع.

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/health` | حالة المزوّد (openrouter/mock)، الأدوات، الخيارات |
| POST | `/api/jobs` | إنشاء مهمة (multipart أو JSON) → `{id}` |
| GET | `/api/jobs` · `/api/jobs/:id` | قائمة المهام / مهمة كاملة |
| GET | `/media/:id/:file` | `final.mp4`, `poster.jpg`, `contact-sheet.jpg`, `subtitles.srt`, `motion.md`, `storyboard.json`, `checks.json`, `pipeline.log` |
| GET/PUT | `/api/brand` · POST `/api/brand/reset` | بروفايل العلامة |
| POST | `/api/references` | إضافة وصف مرجع نصي |

المهام تُنفَّذ في طابور تسلسلي (مهمة واحدة في الوقت نفسه) لأن الجهاز بنواتين و4GB RAM.

## 8. مثال تشغيل من الطرفية

```bash
curl -s -X POST http://127.0.0.1:3001/api/jobs \
  -F "brief=إعلان ريل 30 ثانية لـ «حرّك» بالدارجة البيضاء: هوك قوي، المشكلة، المزايا، كيفاش يخدم، النتيجة، ثم دعوة للتجربة." \
  -F duration=30 -F aspect=portrait -F style=tech-neon -F cta="جرّب حرّك دكا" \
  -F voice=true -F subtitles=true -F music=true
# ثم تابع الحالة:
curl -s http://127.0.0.1:3001/api/jobs/<id> | python3 -m json.tool | head -40
```

## 9. ما الذي اختُبر فعلياً (نتائج حقيقية على هذا الجهاز)

### أ) مسار OpenRouter الحقيقي (نجح)
- الموديلات المطلوبة افتراضياً غير متاحة للمفتاح الحالي: `meta/muse-ember-1.1:free` يعيد **404** («unavailable for free — use the paid slug `meta/muse-ember-1.1`»)، و`z-ai/glm-5.3:free` و`google/gemma-4-*:free` تعيد **429** (rate limit من المزوّد).
- لذلك أضفتُ بديلاً ثالثاً مدمجاً يُجرَّب تلقائياً بعد الاثنين: **`nvidia/nemotron-3-ultra-550b-a55b:free`** (مجاني ومتاح). سلسلة المحاولة: `OPENROUTER_MODEL` ← `OPENROUTER_FALLBACK_MODEL` ← `OPENROUTER_FALLBACK_MODELS` ← البديل المدمج.
- النتيجة: **توليد الـ Storyboard من موديل حقيقي نجح** في مهمتين كاملتين عبر الـ API (15s مربع و45s أفقي، انظر الجدول أدناه) وفي تجربة مباشرة لطلب 30s. الـ Storyboard الناتج عربي، 4–6 مشاهد، يستخدم المحركين (HyperFrames + Remotion)، ويجتاز التحقق الصارم.
- مثال حقيقي على إعادة المحاولة (المهمة 45s): المحاولة 1 فشلت (404 ثم 429 ثم رد غير JSON من Nemotron) ← المحاولة 2 أعادت JSON فيه خطأ schema واحد (`s6: duration must be between 2 and 12 seconds`) ← أُرسلت رسالة تصحيح للموديل ← المحاولة 3 أعادت Storyboard صحيحاً. سجل المهمة (`pipeline.log`) يوضح ذلك سطراً بسطر.
- للتحقق بموديل آخر: ضع `OPENROUTER_MODEL` أو `OPENROUTER_FALLBACK_MODEL` أو `OPENROUTER_FALLBACK_MODELS` في `.env`.

### ب) المهام الكاملة عبر الـ API (نفس مسار الواجهة، العقل = OpenRouter الحقيقي)

| المهمة | المقاس | المدة | المشاهد | الحجم | LUFS / TP | الفحوص | الزمن |
|---|---|---|---|---|---|---|---|
| ريل 30s (mock) | 1080×1920 | 30.03s | 6 (3 HF + 3 Remotion) | 8.8MB | -14.8 / -1.1 | 15/15 | ≈8د10ث |
| ريل 15s + auto-editor (mock) | 1080×1920 | 15.00s | 4 (2 + 2) | 4.8MB | -15.0 / -1.2 | 15/15 | ≈4د22ث |
| منشور 15s (**OpenRouter حقيقي**) | 1080×1080 | 15.03s | 4 (2 + 2) | 3.0MB | -15.0 / -1.2 | 15/15 | ≈3د52ث |
| إعلان 45s (**OpenRouter حقيقي**, نمط cinema) | 1920×1080 | 45.03s | 6 (2 HF + 4 Remotion) | 8.9MB | -15.0 / -1.2 | 15/15 | ≈12د (منها ≈2د للعقل) |

- كل المهام نُفّذت من المحاولة الأولى (الـ mock والـ LLM)، مع صوت `ar-DZ-IsmaelNeural`، سابتايتل محروق + SRT (8 إلى 21 مقطعاً)، موسيقى خلفية.
- **المقاسات**: القوالب تتكيّف تلقائياً: عمودي (تصميم كامل)، مربّع (`short`: كتلة المحتوى مرفوعة أعلى والسابتايتل عند الحافة السفلية)، أفقي (`wide`: عمودان — العنصر البصري يساراً والنص يميناً في hook_cube وcards_3d وfeature_grid وstat_counter، وتايبوغرافي بعرض كامل في kinetic_text). سابتايتل: في العمودي فوق واجهة ريلز (18.5% من الأسفل)، وفي المربع/الأفقي عند 6% من الأسفل بقياس 6% من أصغر ضلع حتى لا يتصادم مع نصوص المشهد.
- ملاحظة: في مهمة 15s المربعة حذّر النظام أن تعليق مشهد واحد (5.8s) أطول من المشهد (5s) بقليل — تنبيه غير مُسقط (يمدّ الصوت قليلاً إلى المشهد التالي) والفحوص نجحت.
- المخرجات والصور في `screenshots/`: `demo-contact-sheet.jpg` و`demo-15s-contact-sheet.jpg` (عمودي)، `test-square-15s-contact-sheet.jpg` (مربع)، `test-landscape-45s-contact-sheet.jpg` + `test-landscape-frame-*.jpg` (أفقي 45s)، `demo-poster.jpg` و`test-*-poster.jpg`، وصور الواجهة `ui-studio.png` و`ui-library.png` و`ui-brand.png`.

### ج) ما لم يُختبر بعد
- المدة 45s بمقاس عمودي (اختُبرت 45s أفقياً و15s/30s عمودياً ومربعاً).
- إيقاف الصوت/السابتايتل/الموسيقى، ورفع فيديو مرجع، وقص الصمت (auto-editor مثبّت but لم يُختبر end-to-end).
- WhisperX (غير مثبّت).
- مسار Cloudflare Pages/Worker (مُوثَّق but لم يُنشر).
- 30 ثانية عمودية (العقل = OpenRouter) — تم 15s/45s but 30s only via mock.

## 10. التراخيص والمصادر المفتوحة (أُخذت منها الأفكار)

| المشروع | الترخيص | ما أُخذ |
|---|---|---|
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Apache-2.0 | هيكل composition، `data-composition-id/start/duration/width/height`، GSAP timeline contract، `hyperframes lint/render`، `window.__timelines`, pseudo-3D، السينما 2.39:1، `data-no-timeline` |
| [remotion-dev/remotion](https://github.com/remotion-dev/remotion) | Remotion License (مجاني للأفراد/الشركات الصغيرة) | `@remotion/bundler` + `renderMedia`, spring/interpolate, AbsoluteFill, OffthreadVideo |
| [remotion-dev/template-next](https://github.com/remotion-dev/template-next) | MIT | هيكل Next.js + Remotion (لم يُستعمل — بُني من الصفر) |
| [openai/remotion-example](https://github.com/openai/remotion-example) | MIT | توليد props من LLM (مصدر إلهام، بُني من الصفر) |
| [remotion-dev/agent-skills](https://github.com/remotion-dev/agent-skills) | MIT | قواعد Remotion (مصدر إلهام، بُني من الصفر) |
| [shanraisshan/claude-code-best-practice](https://github.com/shanraisshan/claude-code-best-practice) | MIT | best practice لـ agent skills (مصدر إلهام) |
| [nexu-io/openmotion](https://github.com/nexu-io/openmotion) | Apache-2.0 | بروفايل العلامة (Brand Kit)، صيغة Motion.md، مرجع لإعادة توليد الأسلوب |
| [veedstudio/open-edit](https://github.com/veedstudio/open-edit) | Apache-2.0 (المحرك الثنائي مغلق بترخيص PolyForm Shield) | أفكار pipeline المونتاج/السابتايتل — لم يُستعمل محركه ولا كوده |
| [legostin/smashcut](https://github.com/legostin/smashcut) | MIT | أفكار «Storyboard أولاً»، قواعد الحرفة (أولوية الصوت، مناطق الأمان) — بدون كود |

الحزم المستعملة: HyperFrames (Apache-2.0)، Remotion (ترخيص Remotion — مجاني للأفراد والشركات الصغيرة، راجع `node_modules/remotion/LICENSE.md` قبل الاستعمال التجاري الواسع)، GSAP (رخصة GSAP القياسية المجانية)، ffmpeg-static (GPL-3.0-or-later للثنائي)، الخطوط Tajawal و Cairo (SIL OFL 1.1)، edge-tts (LGPL/GPL حسب الحزمة، يستدعي خدمة Microsoft Read Aloud)، auto-editor (Unlicense/المصدر المفتوح).

## 11. بنية المجلد

```
harrek/
├─ server/            index.mjs (API+UI) · env.mjs · store.mjs · brain/* · pipeline/*
├─ remotion/          Root.tsx, Scene.tsx, components.tsx, templates/*.tsx
├─ library/hf/        hook_cube.html, kinetic_text.html, quote_card.html
├─ brand/             harrek.brandkit.json, logo.svg/png, avatar.svg/png
├─ assets/fonts/      Tajawal-*, Cairo (OFL)
├─ public/            index.html, styles.css, app.js
├─ scripts/           doctor.mjs, make-brand-assets.mjs, setup-chrome-libs.sh
├─ deploy/            oracle-cloud.md, codespaces.md, cloudflare.md (نشر public), Caddyfile, cloudflare-worker.js
├─ .devcontainer/     devcontainer.json (Codespaces)
├─ .github/           workflows/keepalive.yml (cron), render.yml (render في Actions)
├─ scripts/           ... run-job.mjs (CLI runner للـ Actions)
├─ Dockerfile         صورة ARM64/AMD64: Node 24 + ffmpeg + Chromium + edge-tts + الخطوط
├─ docker-compose.yml خدمة harrek (منفذ 3001، volume لـ data/، env_file .env)
├─ .dockerignore      يستثني .env و node_modules و data/
├─ screenshots/       contact sheet + إطارات + صور الواجهة
├─ data/jobs/<id>/    final.mp4, poster.jpg, contact-sheet.jpg, subtitles.srt/ass, motion.md, storyboard.json, checks.json, build/, tts/
└─ data/references/   الفيديوهات المرجعية المرفوعة و contact sheets
```

## 11.5 المهارات (Claude Skills)

المشروع يقرأ 16 مهارة من `.claude/skills/*/SKILL.md` ويستخرج منها قواعد مختصرة (بميزانية ≤ 5000 حرف) via `lib/skills.mjs`:

- `blender-bpy`, `video-shotcraft` → مسار 3D/Blender (`cloud3d/planner.mjs`)
- `hyperframes`, `arabic-motion-typo`, `arabic-bidi`, `rtl-ready`, `impeccable` → HyperFrames (`server/brain/scene-prompt.mjs`)
- `remotion`, `motion-explainer`, `video-shotcraft` → Remotion/Storyboard (`server/brain/prompt.mjs`)
- `ffmpeg-skill` → ffmpeg (عند الحاجة)

بالإضافة: `animated-shorts`, `anything2explainer`, `reel-editor`, `openmontage`, `seedance-prompts`, `stickman-director`, `video-use`.

الأداة `npm run check:skills` تطبع لكل مسار المهارات المحمّلة وطول النص، وتفشل إذا > 6000 أو إذا ما حمّلش مهارة.

## 12. مرحلة تالية مقترحة

WhisperX لمحاذاة الكلمات (أو تحسين توقيت السابتايتل لكلمات متعددة اللهجات) · تحليل بصري للفيديو المرجعي (لقطات/إيقاع) · فحص DOM آلي للتداخل عبر `hyperframes check --json` · مقاسات إضافية · طابور متوازٍ على جهاز أقوى.

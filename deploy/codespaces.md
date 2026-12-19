# نشر «حرّك» على GitHub Codespaces (مجاني، بلا بطاقة)

هذا الدليل يشرح كيف تشغل **حرّك** داخل **GitHub Codespaces** وتحصل على **رابط عام** لتجربة التطبيق من الهاتف.

## 1. المتطلبات

- حساب GitHub (مجاني).
- repo `Ghanom/harrek` (أو fork).
- مفتاح OpenRouter (اختياري؛ بدونه يعمل mock). ضعه في `.env`.

## 2. إنشاء Codespace

1. repo → Code → Codespaces → Create codespace on main.
2. machine: 4-core/16GB (أو 2-core/8GB). Region: الأقرب.
3. انتظر بناء الحاوية (Dockerfile) — 3–6 min (أول مرة).

> الحاوية تُبنى من `Dockerfile` (Node 24 + ffmpeg + Chromium + edge-tts). ضبط Idle timeout (§6).

## 3. ضبط `.env`

```bash
cp .env.example .env
# عدّل .env وضع OPENROUTER_API_KEY=... (اختياري)
```

`PORT=3001` (افتراضي).

## 4. تشغيل الخادم

الحاوية تبدأ الخادم تلقائياً (CMD = `node server/index.mjs`).

```bash
curl -s localhost:3001/api/health
```

إذا لم يعمل:

```bash
npm start
# أو background:
nohup npm start > /tmp/harrek.log 2>&1 &
```

## 5. رابط عام (تجربة من الهاتف)

1. Ports panel → 3001 → Visibility → Public.
2. انسخ Forwarded Address: `https://<codespace>-3001.app.github.dev`.
3. افتحه في متصفح الهاتف. واجهة RTL عربية.

> 404/401: تأكد Public وأن الخادم يعمل.

## 6. منع النوم (cron job دائماً) — مهم

### 6.1 رفع Idle timeout

Settings (⚙️) → Idle timeout → 240 minutes (4h، الحد الأقصى).

### 6.2 cron خارجي (الحل “دائماً”)

cron داخل Codespace يموت عند النوم، استخدم ping خارجي:

- **cron-job.org** (موصى، مجاني، always-on): New Cronjob → URL `/api/health`، كل 3 ساعات، GET.
- **GitHub Actions** (`.github/workflows/keepalive.yml`): secret `CODESPACE_URL` = forwarded URL. 3h × 8/يوم = 240 min/شهر (ضمن 2000).
- **UptimeRobot / Better Stack** (مجاني، كل 5 min): monitor HTTP على `/api/health`.

> طلب HTTP (ping) يُعد “نشاطاً” ويعيد ضبط مؤقت الخمول. تحقق بعد 4–5 ساعات.

## 7. إيقاف / إعادة تشغيل

- إيقاف: Codespace → Stop (`gh codespace stop`). البيانات تبقى.
- إعادة تشغيل: Codespace → Start. الخادم يبدأ تلقائياً (CMD). انتظر 1–2 min.
- حذف: Delete codespace (بيانات jobs تُفقد). احفظ `data/jobs/` قبل.

## 8. التحديث (pull latest)

```bash
git pull origin main
npm install       # if package.json changed
pkill -f "node server/index.mjs" 2>/dev/null; sleep 1
nohup npm start > /tmp/harrek.log 2>&1 &
```

> Dockerfile يُبنى مرة واحدة عند إنشاء Codespace. إذا تغيّر، أعد إنشاء (Rebuild).

## 9. استكشاف الأخطاء

| المشكلة | السبب / الحل |
|---|---|
| `EADDRINUSE :3001` | خادم قديم. `pkill -f "node server/index.mjs"` ثم أعد. |
| `chromium not found` | الحاوية من Dockerfile (يضم chromium). أو `sudo apt-get install -y chromium`. |
| `edge-tts: command not found` | venv في `/opt/venv`. `which edge-tts` أو `source /opt/venv/bin/activate`. |
| Port 3001 Private | Ports panel → Visibility → Public. |
| Codespace stops despite cron | تأكد URL صحيح وPublic وأن ping يعود 200. |
| نفاد حصة (hours) | قلّل cores (2-core) أو أوقف Codespace عند عدم الاستخدام. |

## 10. الفرق عن Oracle Cloud

| | Codespaces | Oracle Cloud Always Free |
|---|---|---|
| بطاقة | لا | نعم (للتحقق) |
| RAM | 8–16 GB | 12 GB (2 OCPU) / 24 GB (4 OCPU) |
| always-on | لا (cron خارجي) | نعم (VM دائمة) |
| HTTPS | تلقائي (github.dev) | Caddy/Nginx يدوي |
| تكلفة | 120 h/شهر (2-core) | مجاني (Always Free) |
| مثالي لـ | تجربة/تطوير/عرض | إنتاج/دائم |

**توصية:** Codespaces للتجربة والعرض (link من الهاتف). Oracle Cloud للنشر الدائم (`deploy/oracle-cloud.md`).

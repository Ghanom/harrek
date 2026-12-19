# نشر «حرّك» على Oracle Cloud Always Free (Ampere A1 · ARM64)

دليل كامل لنشر التطبيق داخل Docker على حاسبة **VM.Standard.A1.Flex (2 OCPU · 12GB RAM · ARM64)** بنظام **Ubuntu 24.04**.
الصورة `Dockerfile` مبنية على `node:24-bookworm-slim` وتضم كل ما يحتاجه الرندر: Node 24، ffmpeg/ffprobe (مع libass وlibx264)، Chromium، خطوط عربية (Tajawal/Cairo)، Python مع edge-tts (وauto-editor إن توفر). تعمل كما هي على ARM64 وAMD64.

> ملاحظة: التطبيق **بلا تسجيل دخول** حالياً. لا تفتح المنفذ 3001 للعالم بلا حماية. اقرأ §6 قبل الفتح.

---

## 1) إنشاء الحساب والحاسبة (Always Free)

1. أنشئ حساب Oracle Cloud (Always Free) من [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). تحتاج بطاقة بنكية للتحقق فقط (لا تُخصم في Always Free).
2. **اختر المنطقة (Home Region) بعناية**: لا يمكن تغييرها بعد إنشاء الحساب. سعة ARM تختلف بين المناطق، ومناطق مثل `eu-frankfurt-1` أو `eu-madrid-1` أو `me-jeddah-1` عادة أفضل من المناطق المزدحمة.
3. من قائمة الخدمات افتح **Compute → Instances → Create instance**:
   - **Image**: `Canonical Ubuntu` إصدار **24.04** (معمارية aarch64).
   - **Shape**: اختر `Ampere → VM.Standard.A1.Flex` ثم **2 OCPU** و **12 GB** ذاكرة (الحد المجاني يسمح حتى 4 OCPU / 24GB لكل الحساب، و2/12 يكفي ويترك مجالاً لحاسبة أخرى).
   - **Primary VNIC**: تأكد أن الـ Subnet عام (Public subnet) وأن الخيار **Assign a public IPv4 address** مفعّل. احفظ الـ **Public IP**.
   - **SSH keys**: نزّل المفتاح الخاص (`ssh-key-....key`) أو استورد مفتاحك العام.
   - **Boot volume**: الافتراضي (~50GB) يكفي؛ الصورة والطبقات تحتاج ~4GB فقط (يمكن رفعه حتى 200GB ضمن Always Free إن أردت).
4. **تنبيه السعة**: قد تظهر رسالة `Out of host capacity` عند الإنشاء. الحلول: أعد المحاولة بعد قليل، أو جرّب **Availability Domain** آخر في نفس المنطقة، أو أنشئ الحاسبة بـ 1 OCPU / 6GB ثم عدّلها لاحقاً إلى 2/12 من **Instance details → Edit → Edit shape**، أو اختر منطقة أخرى لحساب جديد.

### الاتصال بالحاسبة

```bash
chmod 600 ssh-key-XXXX.key
ssh -i ssh-key-XXXX.key ubuntu@<PUBLIC_IP>
```

---

## 2) الشبكة: فتح المنفذ 3001

المنفذ يُفتح في مكانين: **Security List** في Oracle، ثم جدار الحماية داخل Ubuntu.

### أ) في Oracle Cloud Console

**Networking → Virtual Cloud Networks → VCN → Security Lists → Default Security List → Add Ingress Rules**:

| الحقل | القيمة |
| --- | --- |
| Source CIDR | `0.0.0.0/0` (أفضل: `<IP-جهازك>/32`) |
| IP Protocol | TCP |
| Destination Port Range | `3001` (ولاحقاً `80,443` إن استعملت Caddy) |

### ب) داخل Ubuntu (صور Oracle تحجب المنافذ افتراضياً عبر iptables)

```bash
sudo iptables -I INPUT -p tcp --dport 3001 -j ACCEPT
sudo apt-get update && sudo apt-get install -y iptables-persistent
sudo netfilter-persistent save
```

> بديل أكثر أماناً للمنفذ: لا تفتحه في Security List إطلاقاً، وادخل عبر نفق SSH من جهازك:
> `ssh -i ssh-key-XXXX.key -L 3001:127.0.0.1:3001 ubuntu@<PUBLIC_IP>` ثم افتح `http://localhost:3001`.
> مع هذا الخيار غيّر في `docker-compose.yml` المنفذ إلى `"127.0.0.1:3001:3001"`.

---

## 3) تثبيت Docker و git

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git

# مستودع Docker الرسمي (يدعم arm64 على Ubuntu 24.04)
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

sudo usermod -aG docker ubuntu
newgrp docker        # أو أعد الاتصال بـ SSH
docker version && docker compose version
```

---

## 4) جلب الريبو الخاص `Ghanom/harrek`

المستودع خاص، فتحتاج تصريحاً. الأفضل **Deploy Key** (قراءة فقط، لا ينتهي):

```bash
ssh-keygen -t ed25519 -C "oracle-harrek" -f ~/.ssh/harrek_deploy -N ""
cat ~/.ssh/harrek_deploy.pub
```

1. انسخ الناتج إلى GitHub: **المستودع Ghanom/harrek → Settings → Deploy keys → Add deploy key** (اترك Read-only).
2. اضبط SSH ثم استنسخ:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/harrek_deploy
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config

ssh -T git@github.com        # اكتب yes عند السؤال، والنتيجة المتوقعة: "Hi Ghanom/..." أو رسالة نجاح
git clone git@github.com:Ghanom/harrek.git ~/harrek
cd ~/harrek
```

**بديل: Personal Access Token** (Fine-grained، صلاحية Contents: Read-only على مستودع `harrek` فقط):

```bash
git clone https://github.com/Ghanom/harrek.git ~/harrek   # عند طلب Username: Ghanom وعند Password: التوكن
```

---

## 5) إنشاء `.env` وتشغيل الصورة

```bash
cd ~/harrek
cp .env.example .env
nano .env        # ضع OPENROUTER_API_KEY=sk-or-... (بقية القيم الافتراضية مناسبة)
chmod 600 .env
```

- `.env` مستثنى في `.gitignore` و`.dockerignore`، فلا يدخل الصورة ولا الريبو.
- بدونه يعمل التطبيق بمزوّد وهمي (mock) بلا مفتاح؛ `/api/health` يُظهر `provider.mode: "mock"`.

ابنِ وشغّل:

```bash
docker compose up -d --build
```

- البناء على ARM64 يجري محلياً على الحاسبة (بلا buildx). أول بناء يحتاج تقريباً **5–10 دقائق** على 2 OCPU (apt + npm ci + pip). الصورة النهائية ~1.5–2GB.
- الحاوية تعيد التشغيل تلقائياً (`restart: unless-stopped`).
- مجلد `./data` مربوط بداخل الحاوية `/app/data`؛ يحتفظ بـ `data/jobs/` و`data/references/` و`data/brand.json` حتى بعد إعادة البناء.

```bash
sudo chown -R $USER:$USER ~/harrek/data   # ليصبح النسخ الاحتياطي ممكناً بحساب ubuntu
```

---

## 6) التحقق

```bash
cd ~/harrek
docker compose ps                                   # الحالة: Up ... (healthy)
curl -s localhost:3001/api/health | python3 -m json.tool
docker compose logs -f                             # Ctrl+C للخروج
docker compose exec harrek npm run doctor          # فحص ffmpeg / Chromium / edge-tts / الخطوط
```

في `/api/health` يجب أن ترى:

- `"ok": true`
- `"provider": { "mode": "openrouter", "hasKey": true, ... }`
- `"tools": { "hyperframes": true, "remotion": true, "ffmpeg": true, "edgeTts": true, "autoEditor": true|false, ... }`
- `"envFilePresent": false` في Docker أمر طبيعي: المفتاح يأتي من متغيرات البيئة التي تمرّرها `env_file` في Compose.

اختبار سريع من الطرفية (مهمة 15 ثانية):

```bash
curl -s -X POST http://127.0.0.1:3001/api/jobs \
  -F "brief=إعلان ريل 15 ثانية لـ «حرّك»: هوك قوي، المشكلة، الحل، دعوة للتجربة." \
  -F duration=15 -F aspect=portrait -F style=tech-neon -F cta="جرّب حرّك دكا"
curl -s http://127.0.0.1:3001/api/jobs | python3 -m json.tool | head -30
```

ثم افتح `http://<PUBLIC_IP>:3001` من المتصفح (أو `http://localhost:3001` عبر نفق SSH).

### حماية بسيطة: Caddy + HTTPS + Basic Auth (مستحسن عند وجود دومين)

1. وجّه سجل DNS من نوع `A` للنطاق (مثلاً `harrek.example.com`) إلى `<PUBLIC_IP>`.
2. افتح المنفذين `80` و`443` في Security List وفي iptables (نفس طريقة §2).
3. ثبّت Caddy على الحاسبة:

```bash
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
```

4. ولّد هاش كلمة المرور: `caddy hash-password --plaintext 'كلمة-مرور-قوية'`
5. انسخ `deploy/Caddyfile` إلى `/etc/caddy/Caddyfile` وعدّل النطاق والهاش:
   `sudo nano /etc/caddy/Caddyfile` ثم `sudo systemctl reload caddy`
6. أغلق المنفذ 3001 عن العالم: في `docker-compose.yml` غيّر `"3001:3001"` إلى `"127.0.0.1:3001:3001"` ثم:

```bash
docker compose up -d
sudo systemctl status caddy
```

الآن الوصول عبر `https://harrek.example.com` محمي بشهادة تلقائية من Let's Encrypt واسم مستخدم/كلمة مرور. احذف قاعدة المنفذ 3001 من Security List بعد التأكد.

> تنبيه أمني: التطبيق بلا تسجيل دخول. لا تترك المنفذ 3001 مفتوحاً للعالم. استعمل Basic Auth في Caddy أو نفق SSH، ويمكنك إضافة طبقة حماية أخرى لاحقاً (مثل Cloudflare Access).

---

## 7) التحديثات

```bash
cd ~/harrek
git pull
docker compose up -d --build
docker image prune -f        # اختياري: حذف الصور القديمة
```

> ملاحظة: إن استعملت HTTPS عبر Caddy وعدّلت منفذ Compose إلى `127.0.0.1`، فسيبقى التعديل محلياً؛ إن أعاد `git pull` تغييره أعد التعديل ثم `docker compose up -d`.

---

## 8) النسخ الاحتياطي والاستعادة (`data/`)

`data/` تحوي كل المهام (`data/jobs/`)، الفيديوهات المرجعية (`data/references/`)، وتعديلات العلامة (`data/brand.json`).

```bash
# نسخة احتياطية مضغوطة
tar czf ~/harrek-data-$(date +%F-%H%M).tgz -C ~/harrek data
```

> لأخذ نسخة متسقة أثناء الرندر: `cd ~/harrek && docker compose stop harrek && tar czf ~/harrek-data-$(date +%F-%H%M).tgz -C ~/harrek data && docker compose start harrek`.

نسخة يومية تلقائية (cron للساعة 3 صباحاً، آخر 7 نسخ):

```bash
mkdir -p ~/backups
crontab -e
# أضف السطر:
0 3 * * * tar czf /home/ubuntu/backups/harrek-data-$(date +\%F).tgz -C /home/ubuntu/harrek data && ls -t /home/ubuntu/backups/harrek-data-*.tgz | tail -n +8 | xargs -r rm --
```

لنقل النسخ خارج الحاسبة استعمل `scp` إلى جهازك أو Oracle Object Storage (Always Free 20GB) عبر `oci os object put` أو `rclone`.

الاستعادة (تُستبدل البيانات الحالية):

```bash
cd ~/harrek
docker compose stop harrek
rm -rf data && tar xzf ~/harrek-data-YYYY-MM-DD-HHMM.tgz -C ~/harrek
docker compose start harrek
```

---

## 9) استكشاف الأخطاء

| المشكلة | الحل |
| --- | --- |
| `Out of host capacity` عند إنشاء الحاسبة | أعد المحاولة أو جرّب Availability Domain آخر/منطقة أخرى، أو 1 OCPU/6GB ثم تعديل الـ shape |
| الموقع لا يفتح على `<IP>:3001` | افتح 3001 في Security List **و** iptables (§2)؛ تحقق `docker compose ps` و`curl localhost:3001/api/health` على الحاسبة |
| `/api/health` يعرض `mode: "mock"` | `OPENROUTER_API_KEY` غير موجود في `.env` أو `.env` غير مقروء؛ صحّحه ثم `docker compose up -d` |
| فشل الرندر: Chromium/sandbox | الصورة تضبط `HYPERFRAMES_CHROME_SANDBOX=0` و`HARREK_BROWSER_PATH=/usr/bin/chromium`؛ تحقق من `docker compose exec harrek npm run doctor` |
| `autoEditor: false` | auto-editor اختياري (قصّ الصمت). ثبّته داخل الحاوية مؤقتاً: `docker compose exec harrek pip install auto-editor` ثم `docker compose restart harrek` |
| بطء شديد في البناء أو الرندر | طبيعي على 2 OCPU؛ الرندر يستخدم `--low-memory-mode --workers 1` والطابور تسلسلي |
| نفاد القرص | `docker system df` ثم `docker image prune -f` و`docker builder prune -f` |

---

## 10) اختبار الصورة محلياً (قبل الرفع، اختياري)

على جهاز فيه Docker:

```bash
cp .env.example .env    # ضع المفتاح
docker compose up -d --build
docker compose ps
curl -s localhost:3001/api/health
```

أو لبناء ARM64 من جهاز x86: `docker buildx build --platform linux/arm64 -t harrek:arm64 .`

# Harrek Cloud3D — حاوية GPU للرندر بلا واجهة (المرحلة 2)

حاوية فيها Blender 5.3.0 الرسمي (headless) + `blender-headless-mcp` (رخصة MIT) + جسر HTTP.
تُبنى وتنشر تلقائياً على GHCR: `ghcr.io/ghanom/harrek-cloud3d:latest`.
لا تحتاج GPU للبناء ولا للتشغيل (Cycles CPU / Workbench يعملان بلا كارت). RunPod والبوابة في مرحلة لاحقة.

## البناء محلياً

```bash
docker build -t harrek-cloud3d:local cloud3d/image
```

## التشغيل

```bash
docker run --rm -p 21849:21849 \
  -e MCP_TOKEN=change-me \
  -v harrek-cloud3d-work:/work/sessions \
  harrek-cloud3d:local
```

مع GPU (اختياري، يحتاج NVIDIA Container Toolkit على المضيف):

```bash
docker run --rm --gpus all -p 21849:21849 -e MCP_TOKEN=change-me harrek-cloud3d:local
```

## المتغيّرات

| المتغيّر | الافتراضي | المعنى |
|---|---|---|
| `MCP_TOKEN` | فارغ | توكن Bearer لـ`/mcp`. إن كان فارغاً يُرفض كل طلب بـ401. |
| `MCP_PORT` | `21849` | منفذ HTTP. |
| `WORK_DIR` | `/work/sessions` | جذر مجلدات الجلسات. |
| `IDLE_STOP_MINUTES` | `15` | إذا لم يصل طلب MCP لهذه المدة ينادي `stop_self.sh` ثم ينهي العملية. |
| `SESSION_TTL_HOURS` | `6` | حذف جلسة خاملة بعد هذه المدة (محصور بين 4 و8). |
| `MAX_FILE_MB` | `256` | سقف حجم ملفات الجلسة الواحدة. |
| `BLENDER_BIN` | `/opt/blender/blender` | مسار Blender. |

## المسارات

- `POST /mcp` — Streamable HTTP (stateless, JSON) مع `Authorization: Bearer $MCP_TOKEN`.
- `GET /health` — فحص الحياة، بلا توكن (يستعمله `HEALTHCHECK`).

## الأدوات

- كل أدوات `blender-headless-mcp` (بناء مشاهد، ريج، كاميرات، نص متحرك، رندر Cycles/Workbench، `exec_python`...). كل أداة تشغّل `blender -b --factory-startup -noaudio -P worker.py` بلا X ولا Xvfb.
- `upload_file(session_id, path, data_base64, offset=0, overwrite=False)` — رفع Base64 بقطع حتى 1 MiB.
- `download_file(session_id, path, offset=0, length=65536)` — تنزيل Base64 بقطع حتى 1 MiB.
- `list_files(session_id, path=".", offset=0, limit=200)` — قائمة ملفات الجلسة.
- `blender_health()` — نسخة Blender، الجلسات، الرام، وGPU إن وُجد `nvidia-smi`.

كل أدوات الملفات محصورة داخل `/work/sessions/<session_id>`: تُرفض المسارات المطلقة و`..` والروابط الرمزية وأي مسار خارج الجذر.

## اختبار سريع

```bash
curl -s http://127.0.0.1:21849/health
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:21849/mcp   # 401 بلا توكن
docker exec <container> blender -b --version
```

## البناء والنشر

`.github/workflows/build-cloud3d.yml` يبني `linux/amd64` ويدفع `latest` و`sha-<commit>` إلى GHCR عند كل تغيير في `cloud3d/image/**` أو يدوياً عبر `workflow_dispatch`، بصلاحية `packages: write` و`GITHUB_TOKEN` وبلا أسرار جديدة. بعد البناء يشغّل فحصاً خفيفاً بالـCPU: `blender -b --version` و`/health` و401/200 على `/mcp`.

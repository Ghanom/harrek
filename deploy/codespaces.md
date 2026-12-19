# نشر «حرّك» على GitHub Codespaces (مجاني، بلا بطاقة)

هذا الدليل يشرح كيف تشغل **حرّك** داخل **GitHub Codespaces** وتحصل على **رابط عام** لتجربة التطبيق من الهاتف.

## خطوات سريعة

1. repo → Code → Codespaces → Create codespace on main (4-core/16GB).
2. `cp .env.example .env` (اختياري: OPENROUTER_API_KEY).
3. Ports panel → 3001 → Public → انسخ Forwarded Address.
4. الخادم يبدأ تلقائياً (CMD في Dockerfile).

## منع النوم (cron job دائماً)

- Idle timeout → 240 min (Settings).
- cron خارجي: cron-job.org (كل 3 ساعات) على `/api/health`، أو GitHub Actions (`.github/workflows/keepalive.yml`، secret `CODESPACE_URL`)، أو UptimeRobot.

## قيود

- 120 h/شهر (2-core). wake-up ≈ 1–2 min. للنشر الدائم: `deploy/oracle-cloud.md`.

الدليل الكامل في هذا الملف (النسخة المختصرة).
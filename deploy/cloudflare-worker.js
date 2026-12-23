// Cloudflare Worker that serves the harrek front-end (static HTML/JS) and proxies API calls to the backend.
// Deploy with: npx wrangler deploy (from deploy/ directory), account Ghanom.
const BACKEND = "https://harrek-api.example.com"; // replaced at deploy time via env

const HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: HEADERS });

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(INDEX_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/app.js") {
      return new Response(APP_JS, { headers: { "Content-Type": "application/javascript; charset=utf-8" } });
    }
    if (url.pathname === "/styles.css") {
      return new Response(STYLES_CSS, { headers: { "Content-Type": "text/css; charset=utf-8" } });
    }
    if (url.pathname.startsWith("/api/")) {
      const backend = env.BACKEND_URL || BACKEND;
      const target = backend.replace(/\/$/, "") + url.pathname + url.search;
      const resp = await fetch(target, { method: request.method, headers: request.headers, body: request.body });
      return new Response(resp.body, { status: resp.status, headers: resp.headers });
    }
    if (url.pathname.startsWith("/media/")) {
      const backend = env.BACKEND_URL || BACKEND;
      const target = backend.replace(/\/$/, "") + url.pathname + url.search;
      const resp = await fetch(target, { method: request.method, headers: request.headers, body: request.body });
      return new Response(resp.body, { status: resp.status, headers: resp.headers });
    }
    return new Response("Not found", { status: 404 });
  },
};

const INDEX_HTML = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>حرّك — Motion Graphics بالكود</title>
<link rel="stylesheet" href="/styles.css">
</head><body>
<header class="top"><h1>حرّك</h1><p>Motion Graphics بالكود</p></header>
<main>
  <form id="form">
    <label>الوصف (برومبت):<textarea id="brief" rows="4" placeholder="قهوة مختصة، فيديو 10 ثواني"></textarea></label>
    <div class="row">
      <label>المدة (ث):<input type="number" id="duration" value="10" min="3" max="90"></label>
      <label>النسبة:<select id="aspect"><option value="portrait">عمودي</option><option value="square">مربع</option><option value="landscape">أفقي</option></select></label>
      <label>الدقة:<select id="resolution"><option value="1080">1080p</option><option value="720">720p</option></select></label>
    </div>
    <div class="row">
      <label><input type="checkbox" id="voice" checked> صوت</label>
      <label><input type="checkbox" id="subtitles" checked> ترجمة</label>
      <label><input type="checkbox" id="music" checked> موسيقى</label>
    </div>
    <label>CTA (اختياري):<input type="text" id="cta" placeholder="اطلب الآن"></label>
    <label>الألوان (hex):<input type="text" id="colors" value="#0B0908,#FF6B2C,#E8B45A,#C24A2A" placeholder="bg,primary,secondary,accent"></label>
    <button type="submit">توليد الفيديو</button>
  </form>
  <div id="status"></div>
  <div id="result"></div>
</main>
<script src="/app.js"></script>
</body></html>`;

const APP_JS = `
const $ = (s) => document.querySelector(s);
const form = $('#form');
const status = $('#status');
const result = $('#result');
let jobId = null;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const brief = $('#brief').value.trim();
  const duration = Number($('#duration').value) || 10;
  const aspect = $('#aspect').value;
  const resolution = $('#resolution').value;
  const voice = $('#voice').checked;
  const subtitles = $('#subtitles').checked;
  const music = $('#music').checked;
  const cta = $('#cta').value.trim();
  const colorsRaw = $('#colors').value.trim();
  const colors = {};
  if (colorsRaw) {
    const parts = colorsRaw.split(',').map(s=>s.trim()).filter(Boolean);
    if (parts[0]) colors.bg = parts[0];
    if (parts[1]) colors.primary = parts[1];
    if (parts[2]) colors.secondary = parts[2];
    if (parts[3]) colors.accent = parts[3];
  }
  status.textContent = 'جاري الإرسال…';
  result.innerHTML = '';
  try {
    const r = await fetch('/api/jobs', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ brief, duration, aspect, resolution, voice, subtitles, music, cta, colors }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'فشل الإرسال');
    jobId = j.id;
    status.textContent = 'تم إنشاء المهمة: ' + jobId;
    poll();
  } catch (err) { status.textContent = 'خطأ: ' + err.message; }
});
async function poll() {
  if (!jobId) return;
  try {
    const r = await fetch('/api/jobs/' + jobId);
    const j = await r.json();
    status.textContent = (j.status || '') + ' · ' + (j.progress || 0) + '% · ' + (j.activity || '');
    if (j.status === 'done') {
      const url = '/media/' + jobId + '/final.mp4';
      result.innerHTML = '<video controls src="' + url + '" style="max-width:100%;border-radius:12px"></video><p><a href="' + url + '" target="_blank">فتح الفيديو</a></p>';
      return;
    }
    if (j.status === 'failed') { status.textContent = 'فشل: ' + (j.error || ''); return; }
    setTimeout(poll, 4000);
  } catch (err) { status.textContent = 'خطأ polling: ' + err.message; setTimeout(poll, 6000); }
}
`;

const STYLES_CSS = `
:root{--bg:#0B0908;--fg:#F5F0E8;--acc:#FF6B2C}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font-family:'Tajawal','Cairo',sans-serif;direction:rtl}
.top{padding:24px;text-align:center;border-bottom:1px solid #222}
.top h1{margin:0;font-size:48px;color:var(--acc)}
main{max-width:720px;margin:0 auto;padding:24px}
form{display:flex;flex-direction:column;gap:12px;background:#14100d;padding:20px;border-radius:16px}
label{display:flex;flex-direction:column;gap:4px;font-size:14px}
input,textarea,select{padding:10px;border-radius:8px;border:1px solid #333;background:#0b0908;color:#fff;font-family:inherit}
.row{display:flex;gap:12px;flex-wrap:wrap}
.row label{flex:1;min-width:120px}
button{padding:12px;border:none;border-radius:10px;background:var(--acc);color:#fff;font-weight:700;cursor:pointer}
#status{margin:16px 0;padding:12px;background:#14100d;border-radius:10px}
#result{margin-top:16px;text-align:center}
video{max-width:100%;border-radius:12px}
`;
/* Harrek — chat-only studio. Vanilla JS, no build step. All strings inserted via textContent. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------- owner token (privacy: each visitor sees only their own jobs) ----------
  const OWNER_KEY = "harrek_owner_token";
  const OPTS_KEY = "harrek_chat_opts";
  function makeToken() {
    return (typeof crypto !== "undefined" && crypto.randomUUID)
      ? crypto.randomUUID()
      : (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  }
  let OWNER = "";
  try {
    OWNER = localStorage.getItem(OWNER_KEY) || "";
    if (!OWNER) { OWNER = makeToken(); localStorage.setItem(OWNER_KEY, OWNER); }
  } catch { OWNER = makeToken(); }
  const ownerHeaders = (extra) => Object.assign({ "X-Harrek-Owner": OWNER }, extra || {});

  // ---------- state ----------
  const DEFAULT_OPTS = { aspect: "portrait", duration: 30, resolution: "720", voice: true, subtitles: true, music: true };
  const state = {
    files: [],
    opts: { ...DEFAULT_OPTS },
    touched: {},
    busy: false,
    pollTimer: null,
    skills: [],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(OPTS_KEY) || "{}");
    if (saved && typeof saved === "object") {
      Object.keys(DEFAULT_OPTS).forEach((k) => { if (saved[k] !== undefined) { state.opts[k] = saved[k]; state.touched[k] = true; } });
    }
  } catch {}

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  };
  const fmtSize = (b) => b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(1) + " MB";
  const isVideo = (f) => String(f?.type || "").startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(String(f?.name || ""));

  // ---------- options UI ----------
  const ASPECT_LABEL = { portrait: "عمودي", square: "مربع", landscape: "أفقي" };
  function saveOpts() { try { localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch {} }
  function renderOpts() {
    $("#optsLabel").textContent = `${ASPECT_LABEL[state.opts.aspect] || "عمودي"} · ${state.opts.duration} ث · ${state.opts.resolution}p`;
    $$("[data-group]").forEach((row) => {
      const g = row.dataset.group;
      $$("button", row).forEach((b) => b.classList.toggle("on", String(state.opts[g]) === b.dataset.value));
    });
    $$("[data-toggle]").forEach((b) => b.setAttribute("aria-pressed", state.opts[b.dataset.toggle] ? "true" : "false"));
  }
  $$("[data-group]").forEach((row) => {
    const g = row.dataset.group;
    row.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-value]");
      if (!b) return;
      state.opts[g] = g === "duration" ? Number(b.dataset.value) : b.dataset.value;
      state.touched[g] = true;
      saveOpts(); renderOpts();
    });
  });
  $$("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.toggle;
    state.opts[k] = !state.opts[k];
    state.touched[k] = true;
    saveOpts(); renderOpts();
  }));
  renderOpts();

  // ---------- sheets ----------
  function openSheet(id) {
    const s = document.getElementById(id);
    if (!s) return;
    s.hidden = false;
    document.body.style.overflow = "hidden";
    if (id === "optsSheet") $("#optsBtn").setAttribute("aria-expanded", "true");
  }
  function closeSheets() {
    $$(".sheet").forEach((s) => { s.hidden = true; });
    document.body.style.overflow = "";
    $("#optsBtn").setAttribute("aria-expanded", "false");
  }
  $$("[data-close-sheet]").forEach((n) => n.addEventListener("click", closeSheets));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheets(); });
  $("#optsBtn").addEventListener("click", () => openSheet("optsSheet"));
  $("#openSkills").addEventListener("click", () => { openSheet("skillsSheet"); loadSkills(); });
  $("#openShowcase").addEventListener("click", () => { openSheet("showcaseSheet"); loadGallery(); });

  // ---------- attachments (+) ----------
  const MAX_FILES = 20, MAX_SIZE = 25 * 1024 * 1024;
  function allowedFile(f) {
    const t = String(f.type || "").toLowerCase(), n = String(f.name || "").toLowerCase();
    if (t.startsWith("image/") || t.startsWith("video/") || t.startsWith("audio/") || t.startsWith("text/")) return true;
    if (t === "application/pdf" || t === "application/json") return true;
    return /\.(png|jpe?g|gif|webp|svg|mp4|mov|webm|mkv|avi|mp3|wav|ogg|m4a|aac|pdf|txt|md|csv|json)$/i.test(n);
  }
  function renderFiles() {
    const box = $("#chips");
    box.textContent = "";
    box.hidden = state.files.length === 0;
    state.files.forEach((f, i) => {
      const chip = el("span", "chip" + (isVideo(f) ? " video" : ""));
      chip.append(el("span", null, f.name));
      const x = el("button", null, "×");
      x.type = "button";
      x.setAttribute("aria-label", "احذف " + f.name);
      x.addEventListener("click", () => { state.files.splice(i, 1); renderFiles(); });
      chip.append(x);
      box.append(chip);
    });
  }
  function addFiles(list) {
    const picked = Array.from(list || []);
    picked.forEach((f) => {
      if (state.files.length >= MAX_FILES) return;
      if (f.size > MAX_SIZE) { toast(`«${f.name}» أكبر من 25 ميغا، ما قدرناش نزيدوه.`); return; }
      if (!allowedFile(f)) { toast(`نوع «${f.name}» ما مدعومش.`); return; }
      state.files.push(f);
    });
    renderFiles();
  }
  $("#plusBtn").addEventListener("click", () => $("#fileInput").click());
  $("#fileInput").addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });

  // paste / drop files onto the composer
  const promptBox = $("#prompt");
  promptBox.addEventListener("paste", (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  ["dragover", "drop"].forEach((ev) => document.addEventListener(ev, (e) => {
    if (ev === "dragover") { e.preventDefault(); return; }
    e.preventDefault();
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  }));

  function toast(text) {
    // a transient bot-style system bubble in the thread
    appendBotSimple(text);
  }
  function appendBotSimple(text) {
    const t = $("#thread");
    const m = el("div", "msg bot");
    const card = el("div", "bot-card");
    const p = el("p", "bot-note", text);
    card.append(p);
    m.append(card);
    t.append(m);
    m.scrollIntoView({ behavior: "smooth", block: "end" });
    return m;
  }

  // ---------- reading the prompt ----------
  function parsePrompt(text) {
    const t = String(text || "");
    const out = {};
    // duration
    const d = t.match(/(\d{1,2})\s*(ثانية|ثواني|ث\b|sec|s\b)/i);
    if (d) {
      const n = Number(d[1]);
      if (n > 0) out.duration = n <= 20 ? 15 : n <= 38 ? 30 : 45;
    }
    // aspect
    if (/مربع|1\s*[:：]\s*1|square/i.test(t)) out.aspect = "square";
    else if (/أفقي|افقي|16\s*[:：]\s*9|landscape|يوتيوب|youtube/i.test(t)) out.aspect = "landscape";
    else if (/عمودي|9\s*[:：]\s*16|ريل|ريلز|تيك|تيك\s*توك|ستوري|شورت|reels?|shorts?/i.test(t)) out.aspect = "portrait";
    // resolution
    if (/1080|دقة عالية|أوضح|اوضح|full\s*hd/i.test(t)) out.resolution = "1080";
    else if (/720|أخف|اخف|أسرع|اسرع/i.test(t)) out.resolution = "720";
    // sound switches
    if (/بلا\s*صوت|بدون\s*صوت|بلا\s*تعليق|بدون\s*تعليق|صامت/.test(t)) out.voice = false;
    if (/بلا\s*سابتايتل|بدون\s*سابتايتل|بلا\s*ترجمة|بدون\s*ترجمة|بلا\s*subtitles?/i.test(t)) out.subtitles = false;
    if (/بلا\s*موسيقى|بدون\s*موسيقى|بلا\s*موسيق/.test(t)) out.music = false;
    // 3d mode
    if (/(^|[^a-z0-9])3\s*d([^a-z0-9]|$)|ثلاثي|مجسم|بلندر|blender/i.test(t)) out.mode = "3d";
    return out;
  }

  // ---------- thread rendering ----------
  const STEPS = [
    ["plan", "نفهم طلبك ونكتب الفكرة"],
    ["voice", "نحضّرو التعليق الصوتي"],
    ["build", "نرسمو المشاهد"],
    ["render", "نرندر المشاهد"],
    ["edit", "نركّبو الفيديو"],
    ["check", "نتأكدو من الجودة"],
    ["deliver", "نجهّزو الفيديو"],
  ];
  const STEP_3D = [["plan", "نفهم طلبك ونحضّرو المشهد"], ["render", "نرندر المشهد ثلاثي الأبعاد"], ["deliver", "نجهّزو الفيديو"]];

  function hideIntro() {
    const intro = $("#intro");
    if (intro && !intro.classList.contains("is-tucked")) intro.classList.add("is-tucked");
  }
  function appendUser(text, names) {
    hideIntro();
    const m = el("div", "msg user");
    if (text) m.append(el("div", "bubble-user", text));
    if (names?.length) {
      const files = el("div", "msg-files");
      names.forEach((n) => files.append(el("span", "file-tag", n)));
      m.append(files);
    }
    $("#thread").append(m);
    m.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  function makeBotMessage(threeD) {
    const m = el("div", "msg bot");
    const card = el("div", "bot-card");
    const lead = el("p", "bot-lead", threeD ? "على راسي، بديت المشهد 3D." : "على راسي، بديت.");
    const list = el("ul", "steps");
    const defs = threeD ? STEP_3D : STEPS;
    const rows = new Map();
    defs.forEach(([id, label]) => {
      const li = el("li", "step");
      const dot = el("span", "dot");
      const txt = el("span", null, label);
      li.append(dot, txt);
      list.append(li);
      rows.set(id, li);
    });
    const result = el("div", "result");
    card.append(lead, list, result);
    m.append(card);
    $("#thread").append(m);
    m.scrollIntoView({ behavior: "smooth", block: "end" });
    return { m, rows, result, lead, list };
  }

  function updateBot(ui, job, defs) {
    const steps = Array.isArray(job.steps) ? job.steps : [];
    const byId = new Map(steps.map((s) => [s.id, s]));
    if (!steps.length) {
      // no per-step info: follow overall progress (4 = plan, 18 voice, 22 build, 26 render, 74 edit, 91 check, 97 deliver)
      const bases = { plan: 4, voice: 18, build: 22, render: 26, edit: 74, check: 91, deliver: 97 };
      const p = Number(job.progress) || 0;
      const doneAll = job.status === "done";
      const list = defs.map(([id]) => bases[id] ?? 0);
      defs.forEach(([id], idx) => {
        const li = ui.rows.get(id);
        if (!li) return;
        const base = list[idx];
        const next = list[idx + 1] ?? 101;
        let cls = "step";
        if (doneAll || p >= next || (job.status === "queued" && idx === 0 && p === 0)) cls += " active";
        else if (p >= base) cls += " active";
        if (doneAll || p >= next) cls = "step done";
        li.className = cls;
        li.querySelector(".dot").textContent = li.classList.contains("done") ? "✓" : "";
      });
      return;
    }
    defs.forEach(([id]) => {
      const li = ui.rows.get(id);
      const s = byId.get(id);
      if (!li || !s) { if (li) li.style.display = "none"; return; }
      li.style.display = "";
      li.className = "step" + (s.status === "done" ? " done" : s.status === "active" ? " active" : "");
      li.querySelector(".dot").textContent = s.status === "done" ? "✓" : "";
    });
  }

  function renderResult(ui, job, aspect) {
    ui.result.textContent = "";
    ui.result.className = "result";
    if (job.status === "done") {
      ui.list.style.display = "none";
      ui.lead.textContent = "الفيديو واجد!";
      const id = job.id;
      const file = job.outputs?.video || "final.mp4";
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.src = `/media/${encodeURIComponent(id)}/${encodeURIComponent(file)}`;
      video.poster = `/media/${encodeURIComponent(id)}/poster.jpg`;
      ui.result.classList.add("is-" + (aspect || "portrait"));
      ui.result.append(video);
      const meta = el("div", "result-meta");
      const info = job.outputs?.videoInfo || {};
      const bits = [];
      if (info.width && info.height) bits.push(`${info.width}×${info.height}`);
      if (info.duration) bits.push(`${Number(info.duration).toFixed(0)} ثانية`);
      bits.push("جاهز للنشر");
      meta.append(el("span", null, bits.join(" · ")));
      const dl = el("a", "dl-btn", "حمّل الفيديو");
      dl.href = video.src;
      dl.download = "harrek.mp4";
      dl.setAttribute("download", "harrek.mp4");
      dl.target = "_blank";
      dl.rel = "noopener";
      meta.append(dl);
      ui.result.append(meta);
      const again = el("p", "bot-note", "تبغي تبدّل حاجة؟ اكتب طلب جديد في الشات.");
      ui.result.append(again);
    } else if (job.status === "failed") {
      ui.lead.textContent = "ما قدرناش نكمّلو الفيديو.";
      ui.list.style.display = "none";
      ui.result.append(el("p", "bot-error", "وقع مشكل في الرندر. جرّب مرة أخرى، وإذا عاود نفس المشكل بدّل وصف المشهد شوية."));
    }
    ui.m.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  // ---------- submit ----------
  async function onSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    const text = promptBox.value.trim();
    const hasVideo = state.files.some(isVideo);
    if (text.length < 4 && !hasVideo) { promptBox.focus(); return; }

    const parsed = parsePrompt(text);
    const o = { ...state.opts };
    // prompt drives the settings the visitor did not set by hand
    if (!state.touched.duration && parsed.duration) o.duration = parsed.duration;
    if (!state.touched.aspect && parsed.aspect) o.aspect = parsed.aspect;
    if (!state.touched.resolution && parsed.resolution) o.resolution = parsed.resolution;
    if (!state.touched.voice && parsed.voice === false) o.voice = false;
    if (!state.touched.subtitles && parsed.subtitles === false) o.subtitles = false;
    if (!state.touched.music && parsed.music === false) o.music = false;

    // reflect the effective settings used for this send in the pill
    state.opts = { ...o };
    renderOpts();

    const threeD = parsed.mode === "3d";
    const reverse = !threeD && hasVideo;

    const fd = new FormData();
    fd.append("brief", text || (reverse ? "اعكس الفيديو" : ""));
    fd.append("duration", String(o.duration));
    fd.append("aspect", o.aspect);
    fd.append("resolution", o.resolution);
    fd.append("quality", "fast");
    fd.append("style", "tech-neon");
    fd.append("bg", "#0A0908");
    fd.append("primary", "#FF6B2C");
    fd.append("secondary", "#E8B45A");
    fd.append("accent", "#3B0D12");
    fd.append("cta", "جرّب حرّك دكا");
    fd.append("voice", o.voice ? "true" : "false");
    fd.append("subtitles", o.subtitles ? "true" : "false");
    fd.append("music", o.music ? "true" : "false");
    fd.append("autoEditor", "false");
    state.files.forEach((f) => fd.append("attachments", f));
    if (threeD) {
      fd.append("mode", "3d");
      fd.append("seconds", "6");
    } else if (reverse) {
      fd.append("reverse", "true");
      fd.append("mode", "reverse");
    }

    const names = state.files.map((f) => f.name);
    const shownText = text || "اعكس هاد الفيديو";
    appendUser(shownText, names);
    promptBox.value = "";
    autoGrow();
    const sentFiles = state.files.slice();
    state.files = [];
    renderFiles();

    const ui = makeBotMessage(threeD);
    const defs = threeD ? STEP_3D : STEPS;
    updateBot(ui, { status: "running", steps: [] }, defs);
    setBusy(true);
    try {
      const res = await fetch("/api/jobs", { method: "POST", body: fd, headers: ownerHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "ما قدرناش نبعثو الطلب.");
      const job = data.job || {};
      job.id = data.id;
      updateBot(ui, { ...job, steps: job.steps || [] }, defs);
      startPolling(data.id, ui, defs, o.aspect, { restore: false });
    } catch (err) {
      state.files = sentFiles;
      renderFiles();
      promptBox.value = shownText === "اعكس هاد الفيديو" ? "" : shownText;
      ui.lead.textContent = "تعذّر إرسال الطلب.";
      ui.list.style.display = "none";
      ui.result.append(el("p", "bot-error", String(err.message || err)));
      setBusy(false);
    }
  }
  function setBusy(b) {
    state.busy = b;
    $("#sendBtn").disabled = b;
  }

  function startPolling(id, ui, defs, aspect, opts = {}) {
    if (state.pollTimer) clearInterval(state.pollTimer);
    let fails = 0;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { headers: ownerHeaders() });
        if (!res.ok) { fails++; if (fails >= 8) { clearInterval(state.pollTimer); state.pollTimer = null; setBusy(false); } return; }
        fails = 0;
        const { job } = await res.json();
        if (!job) return;
        updateBot(ui, job, defs);
        if (job.status === "done" || job.status === "failed") {
          clearInterval(state.pollTimer); state.pollTimer = null;
          renderResult(ui, job, job.request?.aspect || aspect);
          setBusy(false);
        }
      } catch { fails++; }
    };
    state.pollTimer = setInterval(tick, 4000);
    tick();
  }

  // ---------- restore the latest unfinished job after a reload ----------
  async function restoreActive() {
    try {
      const res = await fetch("/api/jobs", { headers: ownerHeaders() });
      if (!res.ok) return;
      const { jobs } = await res.json();
      const active = (jobs || []).find((j) => j.status === "queued" || j.status === "running");
      if (!active) return;
      hideIntro();
      appendUser(active.brief || "طلبي", []);
      // eslint-disable-next-line no-unused-vars
      const threeD = active.mode === "3d";
      const ui = makeBotMessage(threeD);
      const defs = threeD ? STEP_3D : STEPS;
      updateBot(ui, { status: "running", steps: [] }, defs);
      setBusy(true);
      startPolling(active.id, ui, defs, active.aspect || "portrait", { restore: true });
    } catch {}
  }

  // ---------- composer behaviour ----------
  function autoGrow() {
    promptBox.style.height = "auto";
    promptBox.style.height = Math.min(160, promptBox.scrollHeight) + "px";
  }
  promptBox.addEventListener("input", autoGrow);
  promptBox.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      $("#composer").requestSubmit();
    }
  });
  $("#composer").addEventListener("submit", onSubmit);
  $$(".starter").forEach((b) => b.addEventListener("click", () => {
    promptBox.value = b.dataset.prompt || "";
    autoGrow();
    promptBox.focus();
  }));

  // ---------- skills socket ----------
  async function loadSkills() {
    try {
      const res = await fetch("/api/skills", { headers: ownerHeaders() });
      if (!res.ok) throw new Error("skills");
      const data = await res.json();
      state.skills = data.skills || [];
      renderSkills();
    } catch {
      $("#skillsList").textContent = "";
      $("#skillsList").append(el("li", "skill", "ما قدرناش نجيبو المهارات. تحقق من الاتصال."));
    }
  }
  function renderSkills() {
    const ul = $("#skillsList");
    ul.textContent = "";
    let on = 0;
    state.skills.forEach((s) => {
      const li = el("li", "skill" + (s.enabled !== false ? " is-on" : ""));
      const plug = el("span", "skill-plug", s.enabled !== false ? "◉" : "○");
      const body = el("div", "skill-body");
      body.append(el("span", "skill-name", s.name + (s.builtin ? " · أساسية" : "")));
      body.append(el("span", "skill-desc", s.description || "مهارة مضافة"));
      const sw = el("button", "switch");
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", s.enabled !== false ? "true" : "false");
      sw.setAttribute("aria-label", "فعّل " + s.name);
      sw.addEventListener("click", async () => {
        sw.disabled = true;
        try {
          const res = await fetch(`/api/skills/${encodeURIComponent(s.id)}`, {
            method: "PUT", headers: ownerHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ enabled: !(s.enabled !== false) }),
          });
          const data = await res.json();
          if (data.skills) { state.skills = data.skills; renderSkills(); }
        } catch { sw.disabled = false; }
      });
      li.append(plug, body, sw);
      if (!s.builtin) {
        const del = el("button", "skill-del", "احذف");
        del.type = "button";
        del.addEventListener("click", async () => {
          del.disabled = true;
          try {
            const res = await fetch(`/api/skills/${encodeURIComponent(s.id)}`, { method: "DELETE", headers: ownerHeaders() });
            const data = await res.json();
            if (data.skills) { state.skills = data.skills; renderSkills(); }
          } catch { del.disabled = false; }
        });
        li.append(del);
      }
      if (s.enabled !== false) on++;
      ul.append(li);
    });
    $("#skillsDot").classList.toggle("off", on === 0);
  }
  $("#skillPick").addEventListener("click", () => $("#skillFile").click());
  $("#skillFile").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 60000) { $("#skillStatus").textContent = "الملف كبير بزاف (الحد 60 كيلوبايت)."; $("#skillStatus").classList.add("bad"); return; }
    const content = await f.text().catch(() => "");
    $("#skillContent").value = content.slice(0, 20000);
    $("#skillFileName").textContent = f.name;
    if (!$("#skillName").value.trim()) $("#skillName").value = f.name.replace(/\.(md|txt|json)$/i, "").replace(/^skill$/i, "مهارة جديدة").slice(0, 60);
    $("#skillStatus").classList.remove("bad");
    $("#skillStatus").textContent = "تحمّل الملف. زيد اسم واربط.";
  });
  $("#skillAdd").addEventListener("click", async () => {
    const name = $("#skillName").value.trim();
    const content = $("#skillContent").value.trim();
    const st = $("#skillStatus");
    st.classList.remove("bad");
    if (name.length < 2) { st.textContent = "اكتب اسم المهارة."; st.classList.add("bad"); return; }
    if (content.length < 20) { st.textContent = "المحتوى قصير. اختَر ملف SKILL.md ولا الصق التعليمات."; st.classList.add("bad"); return; }
    const btn = $("#skillAdd");
    btn.disabled = true;
    st.textContent = "نربطو المهارة…";
    try {
      const res = await fetch("/api/skills", {
        method: "POST", headers: ownerHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ name, content, description: content.replace(/\s+/g, " ").slice(0, 120) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ما قدرناش نضيفو المهارة.");
      state.skills = data.skills || state.skills.concat(data.skill ? [data.skill] : []);
      renderSkills();
      $("#skillName").value = ""; $("#skillContent").value = ""; $("#skillFileName").textContent = "ما اخترت شي";
      st.textContent = "ربطنا المهارة. راهي مفعّلة على الفيديوهات الجايين.";
    } catch (err) {
      st.textContent = String(err.message || err); st.classList.add("bad");
    } finally { btn.disabled = false; }
  });

  // ---------- showcase gallery ----------
  let galleryItems = null;
  async function loadGallery() {
    const g = $("#gallery");
    if (galleryItems) { g.hidden = false; return; }
    let items = [];
    for (const url of ["/showcase/manifest.json", "/media/showcase/manifest.json"]) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) { const d = await res.json(); if (Array.isArray(d?.items)) { items = d.items; break; } }
      } catch {}
    }
    items = items.slice(0, 8);
    galleryItems = items;
    g.textContent = "";
    if (!items.length) { g.hidden = true; $("#galleryEmpty").hidden = false; return; }
    $("#galleryEmpty").hidden = true;
    items.forEach((it) => {
      const ratio = String(it.ratio || "9:16").replace(":", "-");
      const card = el("button", "gal-card ratio-" + ratio);
      card.type = "button";
      const v = document.createElement("video");
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = "metadata";
      if (it.poster) v.poster = it.poster;
      if (it.src) v.src = it.src;
      const info = el("span", "gal-info");
      info.append(el("strong", null, it.title || "نموذج"), el("span", null, it.subtitle || ""));
      card.append(v, info);
      card.addEventListener("click", () => {
        const playing = card.classList.contains("playing");
        $$(".gal-card.playing", g).forEach((c) => { c.classList.remove("playing"); c.querySelector("video")?.pause(); });
        if (!playing) { card.classList.add("playing"); v.play().catch(() => {}); }
      });
      g.append(card);
    });
  }

  // ---------- boot ----------
  autoGrow();
  restoreActive();
})();

/* Harrek UI (RTL Arabic). Vanilla JS, no build step. All user/model strings are inserted via textContent. */
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const state = { health: null, jobId: null, job: null, timer: null, brand: null, references: [], jobs: [], attachments: [] };
  const EXAMPLE_BRIEF = "إعلان ريل 30 ثانية لـ «حرّك» بالدارجة البيضاء: هوك قوي، المشكلة، المزايا، كيفاش يخدم، النتيجة، ثم دعوة للتجربة. النبرة شابة واحترافية.";
  const DEFAULT_COLORS = { bg: "#0A0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#3B0D12" };
  const OWNER_KEY = "harrek_owner_token";
  function ownerToken() {
    try {
      let t = localStorage.getItem(OWNER_KEY);
      if (!t) {
        t = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
        localStorage.setItem(OWNER_KEY, t);
      }
      return t;
    } catch {
      return (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : "anon";
    }
  }
  const OWNER = ownerToken();
  function ownerHeaders(extra) {
    const h = { "X-Harrek-Owner": OWNER };
    if (extra) Object.assign(h, extra);
    return h;
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function hexLabel(input) {
    const b = document.getElementById(input.id + "Hex");
    if (b) b.textContent = input.value.toUpperCase();
  }

  // ---------- tabs ----------
  $$("#tabs button").forEach((btn) =>
    btn.addEventListener("click", () => {
      $$("#tabs button").forEach((b) => b.classList.toggle("active", b === btn));
      $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${btn.dataset.tab}`));
      if (btn.dataset.tab === "library") loadLibrary();
      if (btn.dataset.tab === "brand") loadBrand();
    })
  );
  function goTab(name) {
    const b = $(`#tabs button[data-tab="${name}"]`);
    if (b) b.click();
  }

  // ---------- colors ----------
  ["bg", "primary", "secondary", "accent"].forEach((id) => {
    const inp = document.getElementById(id);
    inp.addEventListener("input", () => {
      hexLabel(inp);
      document.documentElement.style.setProperty(id === "bg" ? "--bg" : `--${id}`, inp.value);
    });
  });
  $("#resetColors").addEventListener("click", () => {
    Object.entries(DEFAULT_COLORS).forEach(([k, v]) => {
      const inp = document.getElementById(k);
      inp.value = v;
      hexLabel(inp);
    });
  });
  $("#fillExample").addEventListener("click", () => {
    $("#brief").value = EXAMPLE_BRIEF;
    $("#brief").focus();
  });

  // ---------- health ----------
  async function loadHealth() {
    try {
      const res = await fetch("/api/health", { headers: ownerHeaders() });
      const h = await res.json();
      state.health = h;
      const badge = $("#providerBadge");
      const notice = $("#providerNotice");
      if (h.provider.mode === "openrouter") {
        badge.className = "provider live";
        badge.textContent = "متصل";
        badge.title = "العقل متصل ويعمل";
        notice.className = "notice info hidden";
      } else {
        badge.className = "provider mock";
        badge.textContent = "تجريبي";
        badge.title = "وضع تجريبي — Storyboard mock";
        notice.className = "notice hidden";
      }
      if (!h.tools.autoEditor) {
        const t = $("#autoEditor");
        t.disabled = true;
        t.closest("label").title = "أداة auto-editor غير مثبّتة على هذا الجهاز";
      }
    } catch {
      $("#providerBadge").textContent = "الخادم غير متاح";
    }
  }

  // ---------- job creation ----------
  $("#jobForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const brief = $("#brief").value.trim();
    if (brief.length < 4) {
      $("#brief").focus();
      $("#brief").style.borderColor = "#F87171";
      return;
    }
    $("#brief").style.borderColor = "";
    const fd = new FormData();
    fd.append("brief", brief);
    fd.append("duration", $('input[name="duration"]:checked').value);
    fd.append("aspect", $("#aspect").value);
    fd.append("style", $("#style").value);
    fd.append("bg", $("#bg").value);
    fd.append("primary", $("#primary").value);
    fd.append("secondary", $("#secondary").value);
    fd.append("accent", $("#accent").value);
    fd.append("cta", $("#cta").value.trim() || "جرّب حرّك دكا");
    fd.append("voice", $("#voice").checked ? "true" : "false");
    fd.append("subtitles", $("#subtitles").checked ? "true" : "false");
    fd.append("music", $("#music").checked ? "true" : "false");
    fd.append("autoEditor", $("#autoEditor").checked ? "true" : "false");
    fd.append("reference", $("#reference").value.trim());
    const file = $("#referenceVideo").files[0];
    if (file) fd.append("referenceVideo", file);
    (state.attachments || []).forEach((f) => fd.append("attachments", f));

    const btn = $("#submitBtn");
    btn.disabled = true;
    btn.textContent = "جارٍ إرسال الطلب…";
    try {
      const res = await fetch("/api/jobs", { method: "POST", body: fd, headers: ownerHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل إنشاء المهمة");
      state.jobId = data.id;
      state.job = data.job;
      $("#jobEmpty").classList.add("hidden");
      $("#jobView").classList.remove("hidden");
      renderJob(data.job);
      startPolling(data.id);
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<svg class="spark" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z"/></svg> أنشئ الفيديو';
    }
  });

  function startPolling(id) {
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${id}`, { headers: ownerHeaders() });
        if (!res.ok) return;
        const { job } = await res.json();
        if (state.jobId !== id) return;
        state.job = job;
        renderJob(job);
        if (job.status === "done" || job.status === "failed") {
          clearInterval(state.timer);
          state.timer = null;
          if (job.status === "done" && state.health) {
            /* keep the completion visible */
          }
        }
      } catch {
        /* keep polling */
      }
    }, 1200);
  }

  const STEP_ICON = { pending: "•", active: "◐", done: "✓", failed: "✗", retry: "↻" };
  const STATUS_LABEL = { queued: "في الانتظار", running: "قيد التنفيذ", done: "مكتمل", failed: "فشل" };

  function renderJob(job) {
    const view = $("#jobView");
    view.textContent = "";
    $("#jobEmpty").classList.add("hidden");
    view.classList.remove("hidden");

    // header
    const head = el("div", "job-head");
    const title = el("h2", "", "مهمة الإنتاج");
    head.appendChild(title);
    const pills = el("div", "btn-row");
    pills.style.margin = "0";
    const statusCls = job.status === "done" ? "ok" : job.status === "failed" ? "bad" : job.status === "running" ? "run" : "";
    pills.appendChild(el("span", `pill ${statusCls}`, STATUS_LABEL[job.status] || job.status));
         if (job.provider) pills.appendChild(el("span", `pill ${job.provider === "openrouter" ? "ok" : "retry"}`, job.provider === "openrouter" ? "العقل: متصل" : "العقل: تجريبي"));
    pills.appendChild(el("span", "pill", `المحاولة ${job.currentAttempt || Math.max(1, job.attempts?.length || 1)} / 3`));
    head.appendChild(pills);
    view.appendChild(head);

    // progress
    const prog = el("div", "progress");
    const bar = el("i");
    bar.style.width = `${job.progress || 0}%`;
    prog.appendChild(bar);
    view.appendChild(prog);
    const meta = el("div", "progress-meta");
    meta.appendChild(el("span", "activity", job.activity || ""));
    meta.appendChild(el("span", "", `${job.progress || 0}%`));
    view.appendChild(meta);

    if (job.notice) {
      const n = el("div", "notice " + (job.provider === "openrouter" ? "info" : ""), job.notice);
      n.style.margin = "0 0 14px";
      view.appendChild(n);
    }

    // steps
    const steps = el("ul", "steps");
    (job.steps || []).forEach((s) => {
      const li = el("li", s.status);
      li.appendChild(el("span", "ic", STEP_ICON[s.status] || "•"));
      const lab = el("span", "lab", s.label);
      if (s.detail) lab.appendChild(el("span", "det", s.detail));
      li.appendChild(lab);
      steps.appendChild(li);
    });
    view.appendChild(steps);

    // scenes
    if (job.scenes && job.scenes.length) {
      const chips = el("div", "scene-chips");
      job.scenes.forEach((s, i) => {
        const c = el("span", `scene-chip ${s.status || ""}`);
        c.appendChild(el("span", "eng " + s.engine, s.engine === "hyperframes" ? "محرّك الرندر" : "وكلاء الإخراج"));
        c.appendChild(document.createTextNode(`${i + 1}. ${s.templateLabel || s.template} · ${Number(s.duration).toFixed(1)}s`));
        chips.appendChild(c);
      });
      view.appendChild(chips);
    }

    // checks
    if (job.checks && job.checks.length) {
      const grid = el("div", "checks");
      job.checks.forEach((c) => {
        const d = el("div", `check ${c.ok ? "ok" : "bad"}`);
        d.appendChild(el("span", "mk", c.ok ? "✓" : "✗"));
        const box = el("div");
        box.appendChild(el("b", "", c.label));
        box.appendChild(el("span", "", c.detail));
        d.appendChild(box);
        grid.appendChild(d);
      });
      view.appendChild(grid);
    }

    if (job.error) view.appendChild(el("div", "error-box", job.error));

    // result
    if (job.outputs && job.status === "done") {
      const base = `/media/${job.id}`;
      const result = el("div", "result");
      const vw = el("div", "video-wrap");
      const video = el("video");
      video.id = "finalVideo";
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (job.outputs.poster) video.poster = `${base}/${job.outputs.poster}`;
      video.src = `${base}/${job.outputs.video}`;
      vw.appendChild(video);
      result.appendChild(vw);

      const side = el("div", "result-side");
      side.appendChild(el("h3", "", "الفيديو جاهز ✅"));
      const vi = job.outputs.videoInfo || {};
      const metricsLine = el("p");
      const metricsLtr = el("span", "ltr", `${vi.width || "?"}×${vi.height || "?"} · ${Number(vi.fps || 0).toFixed(0)}fps · ${Number(vi.duration || 0).toFixed(2)}s${job.metrics?.loudnessI != null ? ` · ${Number(job.metrics.loudnessI).toFixed(1)} LUFS` : ""}`);
      metricsLine.appendChild(metricsLtr);
      side.appendChild(metricsLine);
      const btns = el("div", "btn-row");
      const mk = (href, label, download = true) => {
        const a = el("a", "ghost", label);
        a.href = href;
        if (download) {
          a.setAttribute("download", "");
          a.classList.add("primary");
          a.style.width = "auto";
          a.style.padding = "10px 18px";
          a.style.fontSize = "14px";
        }
        return a;
      };
      btns.appendChild(mk(`${base}/${job.outputs.video}`, "⬇ تحميل MP4"));
      if (job.outputs.srt) btns.appendChild(mk(`${base}/${job.outputs.srt}`, "تحميل SRT"));
      if (job.outputs.contactSheet) btns.appendChild(mk(`${base}/${job.outputs.contactSheet}`, "contact sheet", false));
      btns.appendChild(mk(`${base}/${job.outputs.motionMd}`, "Motion.md", false));
      btns.appendChild(mk(`${base}/${job.outputs.storyboard}`, "Storyboard", false));
      side.appendChild(btns);

      const warns = job.warnings || [];
      if (warns.length) side.appendChild(el("p", "", `تنبيهات: ${warns.join(" · ")}`));
      result.appendChild(side);
      view.appendChild(result);

      if (job.outputs.contactSheet) {
        const img = el("img", "sheet");
        img.src = `${base}/${job.outputs.contactSheet}?t=${encodeURIComponent(job.updatedAt || "")}`;
        img.alt = "contact sheet للمراجعة";
        view.appendChild(el("h3", "", "Contact sheet (24 إطار للمراجعة)"));
        view.appendChild(img);
      }

      const det = el("details", "files");
      det.appendChild(el("summary", "", "عرض الـ Storyboard JSON"));
      fetch(`${base}/${job.outputs.storyboard}`)
        .then((r) => r.text())
        .then((t) => {
          const pre = el("pre", "", t);
          det.appendChild(pre);
        })
        .catch(() => {});
      view.appendChild(det);

      const det2 = el("details", "files");
      det2.appendChild(el("summary", "", "عرض Motion.md"));
      fetch(`${base}/${job.outputs.motionMd}`)
        .then((r) => r.text())
        .then((t) => det2.appendChild(el("pre", "", t)))
        .catch(() => {});
      view.appendChild(det2);
    } else if (job.status === "running" || job.status === "queued") {
      view.appendChild(el("p", "hint", "المخرجات ستظهر هنا تلقائياً عند انتهاء الرندر والفحص."));
    }
  }

  // ---------- library ----------
  async function loadLibrary() {
    const grid = $("#libraryGrid");
    try {
      const res = await fetch("/api/jobs", { headers: ownerHeaders() });
      const { jobs } = await res.json();
      state.jobs = jobs;
      grid.textContent = "";
      if (!jobs.length) {
        grid.appendChild(el("div", "empty-state", "ما زالت المكتبة فارغة. أنشئ أول فيديو من الاستوديو وسيظهر هنا مع إمكانية التحميل وإعادة الاستخدام."));
        return;
      }
      jobs.forEach((j) => {
        const card = el("article", "lib-card");
        const thumb = el("div", "lib-thumb");
        if (j.outputs?.poster) {
          const img = el("img");
          img.src = `/media/${j.id}/${j.outputs.poster}`;
          img.alt = "ملصق الفيديو";
          img.loading = "lazy";
          thumb.appendChild(img);
        } else {
          thumb.appendChild(el("div", "job-empty", j.status === "running" ? "قيد الرندر…" : "لا يوجد فيديو"));
        }
        card.appendChild(thumb);
        const body = el("div", "lib-body");
        body.appendChild(el("p", "", j.brief || "بدون وصف"));
        const meta = el("div", "lib-meta");
        meta.appendChild(el("span", "", `${j.duration || "?"} ثانية`));
                 meta.appendChild(el("span", "", j.provider === "openrouter" ? `متصل` : "تجريبي"));
        meta.appendChild(el("span", "", `${j.attempts} محاولة`));
        if (j.outputs?.videoInfo) meta.appendChild(el("span", "ltr", `${j.outputs.videoInfo.width}×${j.outputs.videoInfo.height}`));
        if (j.checksTotal) meta.appendChild(el("span", "", `${j.checksPassed}/${j.checksTotal} فحص`));
        body.appendChild(meta);
        if (j.notice && j.provider === "mock") body.appendChild(el("div", "hint", "أُنشئ بوضع mock"));
        const actions = el("div", "lib-actions");
        if (j.status === "done" && j.outputs?.video) {
          const a = el("a", "", "تحميل MP4");
          a.href = `/media/${j.id}/${j.outputs.video}`;
          a.setAttribute("download", "");
          actions.appendChild(a);
          if (j.outputs.contactSheet) {
            const s = el("a", "ghost", "Sheet");
            s.href = `/media/${j.id}/${j.outputs.contactSheet}`;
            s.target = "_blank";
            s.style.background = "rgba(255,255,255,.05)";
            s.style.color = "#E2E8F0";
            actions.appendChild(s);
          }
        }
        const reuse = el("button", "", "إعادة الاستخدام");
        reuse.addEventListener("click", () => reuseJob(j));
        actions.appendChild(reuse);
        body.appendChild(actions);
        card.appendChild(body);
        grid.appendChild(card);
      });
    } catch (err) {
      grid.textContent = "";
      grid.appendChild(el("div", "empty-state", `تعذّر تحميل المكتبة: ${err.message}`));
    }
  }
  function reuseJob(j) {
    const o = j.options || {};
    $("#brief").value = o.brief || j.brief || "";
    const d = document.querySelector(`input[name="duration"][value="${o.duration || 30}"]`);
    if (d) d.checked = true;
    if (o.aspect) $("#aspect").value = o.aspect;
    if (o.style) $("#style").value = o.style;
    if (o.colors) {
      ["bg", "primary", "secondary", "accent"].forEach((k) => {
        if (o.colors[k]) {
          const inp = document.getElementById(k);
          inp.value = o.colors[k];
          hexLabel(inp);
        }
      });
    }
    if (o.cta) $("#cta").value = o.cta;
    if (o.voice !== undefined) $("#voice").checked = Boolean(o.voice);
    if (o.subtitles !== undefined) $("#subtitles").checked = Boolean(o.subtitles);
    if (o.music !== undefined) $("#music").checked = Boolean(o.music);
    if (o.autoEditor !== undefined && !$("#autoEditor").disabled) $("#autoEditor").checked = Boolean(o.autoEditor);
    goTab("studio");
    $("#brief").focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("#refreshLibrary").addEventListener("click", loadLibrary);

  // ---------- brand ----------
  async function loadBrand() {
    try {
      const res = await fetch("/api/brand", { headers: ownerHeaders() });
      const { brand, references } = await res.json();
      state.brand = brand;
      state.references = references || [];
      $("#brandName").value = brand.name || "";
      $("#brandNameEn").value = brand.nameEn || "";
      $("#brandHandle").value = brand.handle || "";
      $("#brandTagline").value = brand.tagline || "";
      $("#bBg").value = brand.colors.bg;
      $("#bPrimary").value = brand.colors.primary;
      $("#bSecondary").value = brand.colors.secondary;
      $("#bAccent").value = brand.colors.accent;
      $("#brandTone").value = brand.voice?.tone || "";
      $("#brandVoice").value = brand.voice?.ttsVoice || "ar-DZ-IsmaelNeural";
      $("#brandRate").value = brand.voice?.rate || "+0%";
      $("#brandRules").value = (brand.rules || []).join("\n");
      $("#brandStatus").textContent = brand.isCustom ? "البروفايل المخصص محفوظ في data/brand.json" : "البروفايل الافتراضي لـ «حرّك» (brand/harrek.brandkit.json)";
      renderReferences();
    } catch (err) {
      $("#brandStatus").textContent = `تعذّر تحميل البروفايل: ${err.message}`;
    }
  }
  function renderReferences() {
    const box = $("#refList");
    box.textContent = "";
    if (!state.references.length) {
      box.appendChild(el("div", "hint", "لا توجد مراجع بعد. أضف وصف أسلوب أو ارفع فيديو مرجعي من الاستوديو."));
      return;
    }
    state.references.forEach((r) => {
      const box = el("div", "ref-item");
      if (r.video?.sheet) {
        const img = el("img");
        img.src = `/references/${r.video.sheet}`;
        img.alt = "contact sheet للمرجع";
        item.appendChild(img);
      }
      const txt = el("div");
      txt.appendChild(el("div", "", r.description || ""));
      const meta = r.video ? `فيديو مرجعي · ${r.video.width}×${r.video.height} · ${Number(r.video.duration || 0).toFixed(1)}s` : "وصف نصي";
      txt.appendChild(el("small", "", `${meta} · ${new Date(r.createdAt).toLocaleString("ar-DZ")}`));
      item.appendChild(txt);
      box.appendChild(item);
    });
  }
  $("#brandForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: $("#brandName").value,
      nameEn: $("#brandNameEn").value,
      handle: $("#brandHandle").value,
      tagline: $("#brandTagline").value,
      colors: { bg: $("#bBg").value, primary: $("#bPrimary").value, secondary: $("#bSecondary").value, accent: $("#bAccent").value },
      voice: { tone: $("#brandTone").value, ttsVoice: $("#brandVoice").value, rate: $("#brandRate").value },
      rules: $("#brandRules").value.split("\n").map((s) => s.trim()).filter(Boolean),
    };
    try {
      const res = await fetch("/api/brand", { method: "PUT", headers: ownerHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "خطأ");
      $("#brandStatus").textContent = "تم الحفظ ✅ سيُستعمل البروفايل في المهام القادمة.";
      applyBrandColorsToStudio(data.brand);
      loadHealth();
    } catch (err) {
      $("#brandStatus").textContent = `فشل الحفظ: ${err.message}`;
    }
  });
  $("#brandReset").addEventListener("click", async () => {
    const res = await fetch("/api/brand/reset", { method: "POST", headers: ownerHeaders() });
    const data = await res.json();
    applyBrandColorsToStudio(data.brand);
    loadBrand();
    loadHealth();
  });
  function applyBrandColorsToStudio(brand) {
    ["bg", "primary", "secondary", "accent"].forEach((k) => {
      const inp = document.getElementById(k);
      if (brand?.colors?.[k]) {
        inp.value = brand.colors[k];
        hexLabel(inp);
      }
    });
    const nameEl = $(".brand h1");
    if (nameEl && brand?.name) nameEl.firstChild.textContent = `${brand.name} `;
  }

  // ---------- 3D scene (three.js, CDN with fallback) ----------
  async function initScene3D() {
    const canvas = document.getElementById("scene3d");
    if (!canvas) return;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fallback = document.getElementById("sceneFallback");
    let THREE = null;
    const cdns = [
      "https://esm.sh/three@0.160.0",
      "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"
    ];
    for (const url of cdns) {
      try { THREE = await import(url); break; } catch (e) { THREE = null; }
    }
    if (reduced || !THREE || !THREE.WebGLRenderer) {
      canvas.style.display = "none";
      if (fallback) fallback.style.display = "grid";
      return;
    }
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xFAF7F2, 5, 12);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 5.2);
    const ambient = new THREE.AmbientLight(0xF4EDE1, 0.35);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xFF6B2C, 1.3); key.position.set(3, 4, 5); key.castShadow = true; key.shadow.mapSize.set(512, 512); scene.add(key);
    const rim = new THREE.PointLight(0xE8B45A, 1.0, 20); rim.position.set(-4, -2, -3); scene.add(rim);
    const fill = new THREE.PointLight(0x3B0D12, 0.8, 20); fill.position.set(0, -3, 4); scene.add(fill);

    const group = new THREE.Group();
    scene.add(group);

    // inner torus (ribbon)
    const torusGeo = new THREE.TorusGeometry(1.35, 0.07, 16, 72);
    const torusMat = new THREE.MeshStandardMaterial({ color: 0xE8B45A, metalness: 0.55, roughness: 0.28 });
    const torus = new THREE.Mesh(torusGeo, torusMat);
    torus.castShadow = true; torus.receiveShadow = true;
    group.add(torus);

    // outer thin torus
    const torus2Geo = new THREE.TorusGeometry(1.9, 0.03, 12, 72);
    const torus2Mat = new THREE.MeshStandardMaterial({ color: 0xFF6B2C, metalness: 0.45, roughness: 0.35 });
    const torus2 = new THREE.Mesh(torus2Geo, torus2Mat);
    torus2.rotation.x = Math.PI / 2;
    group.add(torus2);

    // floating video frames in a ring
    const frameGeo = new THREE.BoxGeometry(0.85, 0.5, 0.05);
    const frames = [];
    const count = 5;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xFFFFFF,
        metalness: 0.15, roughness: 0.25,
        emissive: i % 2 ? 0xFF6B2C : 0xE8B45A, emissiveIntensity: 0.12
      });
      const m = new THREE.Mesh(frameGeo, mat);
      m.position.set(Math.cos(angle) * 1.9, Math.sin(angle) * 0.35, Math.sin(angle) * 1.9);
      m.rotation.y = -angle;
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      frames.push(m);
    }

    function resize() {
      const w = canvas.clientWidth || 400;
      const h = canvas.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    resize();
    window.addEventListener("resize", resize);
    let mx = 0, my = 0, tx = 0, ty = 0;
    canvas.addEventListener("mousemove", (e) => {
      const r = canvas.getBoundingClientRect();
      mx = (e.clientX - r.left) / r.width * 2 - 1;
      my = -((e.clientY - r.top) / r.height) * 2 + 1;
    });
    let scrollY = 0;
    window.addEventListener("scroll", () => { scrollY = window.scrollY; }, { passive: true });
    let visible = true;
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((ents) => { ents.forEach((e) => { visible = e.isIntersecting; }); }, { threshold: 0.05 });
      io.observe(canvas);
    }
    let t = 0;
    function animate() {
      requestAnimationFrame(animate);
      if (document.visibilityState === "hidden") return;
      if (!visible) return;
      t += 0.004;
      tx += (mx - tx) * 0.06;
      ty += (my - ty) * 0.06;
      camera.position.x = tx * 0.6;
      camera.position.y = ty * 0.4;
      camera.lookAt(0, 0, 0);
      const sr = scrollY * 0.00025;
      group.rotation.y = sr + t * 0.35;
      group.rotation.x = Math.sin(t * 0.5) * 0.08;
      frames.forEach((m, i) => {
        m.rotation.x = Math.sin(t + i) * 0.12;
        m.position.y = Math.sin(t * 0.8 + i) * 0.08;
      });
      renderer.render(scene, camera);
    }
    animate();
  }

  // ---------- boot ----------
  const qTab = new URLSearchParams(location.search).get("tab");
  if (qTab && ["studio", "library", "brand"].includes(qTab)) goTab(qTab);
  loadHealth().then(async () => {
    try {
      const r = await fetch("/api/brand", { headers: ownerHeaders() });
      const { brand } = await r.json();
      applyBrandColorsToStudio(brand);
    } catch {
      /* ignore */
    }
  });
  initScene3D();

  // ---------- reveal on scroll ----------
  const revealEls = Array.from(document.querySelectorAll(".reveal"));
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); } });
    }, { threshold: 0.15 });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  // ---------- hero demo ----------
  const demoTyped = document.getElementById("demoTyped");
  const demoBar = document.getElementById("demoBar");
  const demoStep = document.getElementById("demoStep");
  const demoResult = document.getElementById("demoResult");
  const demoProgress = document.getElementById("demoProgress");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PROMPT = "إعلان ريل 30 ثانية لـ «حرّك» بالدارجة البيضاء: هوك قوي، المزايا، النتيجة، ثم دعوة للتجربة.";
  let demoTimer = null;
  function runDemo() {
    if (reduced) {
      if (demoTyped) demoTyped.textContent = PROMPT;
      if (demoBar) demoBar.style.width = "100%";
      if (demoStep) demoStep.textContent = "الفيديو جاهز";
      if (demoResult) demoResult.classList.add("show");
      return;
    }
    if (!demoTyped) return;
    demoTyped.textContent = "";
    if (demoResult) demoResult.classList.remove("show");
    if (demoBar) demoBar.style.width = "0%";
    if (demoProgress) demoProgress.style.display = "";
    let i = 0;
    const typeSpeed = 45;
    function typeNext() {
      if (i < PROMPT.length) {
        demoTyped.textContent += PROMPT.charAt(i);
        i++;
        demoTimer = setTimeout(typeNext, typeSpeed);
      } else {
        // render phase
        if (demoStep) demoStep.textContent = "جارٍ كتابة Storyboard…";
        let p = 0;
        const steps = ["جارٍ كتابة Storyboard…", "توليد الصوت العربي…", "رندر المشاهد…", "تجميع المشاهد…", "دمج وفحص…", "فحص…"];
        let si = 0;
        const tick = setInterval(() => {
          p += 4;
          if (demoBar) demoBar.style.width = Math.min(p, 100) + "%";
          if (p % 18 === 0 && si < steps.length) { if (demoStep) demoStep.textContent = steps[si++]; }
          if (p >= 100) {
            clearInterval(tick);
            if (demoStep) demoStep.textContent = "الفيديو جاهز ✅";
            setTimeout(() => {
              if (demoResult) demoResult.classList.add("show");
              if (demoProgress) demoProgress.style.display = "none";
            }, 400);
            setTimeout(runDemo, 4500);
          }
        }, 60);
      }
    }
    demoTimer = setTimeout(typeNext, 600);
  }
  const demoEl = document.getElementById("heroDemo");
  if (demoEl) {
    if ("IntersectionObserver" in window) {
      const dio = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) { runDemo(); }
          else { if (demoTimer) { clearTimeout(demoTimer); demoTimer = null; } }
        });
      }, { threshold: 0.25 });
      dio.observe(demoEl);
    } else {
      runDemo();
    }
  }

  // ---------- particles canvas ----------
  const canvas = document.getElementById("particles");
  if (canvas && !reduced) {
    const ctx = canvas.getContext("2d");
    let w, h, pts = [];
    function resize() { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; }
    resize();
    window.addEventListener("resize", resize);
    for (let i = 0; i < 40; i++) pts.push({ x: Math.random()*w, y: Math.random()*h, r: Math.random()*1.2+0.3, vx: (Math.random()-.5)*.15, vy: (Math.random()-.5)*.15 });
    function draw() {
      ctx.clearRect(0,0,w,h);
      pts.forEach((p) => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
        ctx.fillStyle = "rgba(232,180,90,0.35)"; ctx.fill();
      });
      requestAnimationFrame(draw);
    }
    draw();
  }

  // ---------- waitlist ----------
  const waitlistForm = document.getElementById("waitlistForm");
  if (waitlistForm) {
    waitlistForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = (document.getElementById("waitlistEmail").value || "").trim();
      if (!email) return;
      const list = JSON.parse(localStorage.getItem("harrek_waitlist") || "[]");
      if (!list.includes(email)) list.push(email);
      localStorage.setItem("harrek_waitlist", JSON.stringify(list));
      const st = document.getElementById("waitlistStatus");
      if (st) st.textContent = "تم التسجيل. سنوافيك عند الإطلاق.";
      waitlistForm.reset();
    });
  }
  document.querySelectorAll("[data-waitlist]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const box = document.getElementById("waitlistBox");
      if (box) box.scrollIntoView({ behavior: "smooth", block: "center" });
      const inp = document.getElementById("waitlistEmail");
      if (inp) inp.focus();
    });
  });

  // ---------- uploads ----------
  const MAX_FILES = 20;
  const MAX_SIZE = 25 * 1024 * 1024;
  const ALLOWED_MIME = /^(image|video|audio)\//;
  const ALLOWED_EXT = /\.(png|jpe?g|gif|webp|svg|mp4|mov|webm|mkv|m4v|mp3|wav|ogg|m4a|pdf|txt|md|json|csv)$/i;
  function fmtSize(b) { if (b < 1024) return b + " B"; if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB"; return (b / (1024 * 1024)).toFixed(1) + " MB"; }
  function renderUploads() {
    const list = document.getElementById("uploadList");
    const err = document.getElementById("uploadError");
    if (!list) return;
    list.textContent = "";
    if (err) err.textContent = "";
    state.attachments.forEach((f, idx) => {
      const item = el("div", "upload-item");
      item.appendChild(el("span", "name", f.name));
      item.appendChild(el("span", "meta", `${f.type || "file"} · ${fmtSize(f.size)}`));
      const btn = el("button", "", "×");
      btn.type = "button";
      btn.addEventListener("click", () => { state.attachments.splice(idx, 1); renderUploads(); });
      item.appendChild(btn);
      list.appendChild(item);
    });
  }
  function addFiles(files) {
    const err = document.getElementById("uploadError");
    if (err) err.textContent = "";
    const arr = Array.from(files || []);
    for (const f of arr) {
      if (state.attachments.length >= MAX_FILES) { if (err) err.textContent = `الحد الأقصى ${MAX_FILES} ملف.`; break; }
      if (f.size > MAX_SIZE) { if (err) err.textContent = `${f.name}: حجم أكبر من 25MB.`; continue; }
      if (!ALLOWED_MIME.test(f.type) && !ALLOWED_EXT.test(f.name)) { if (err) err.textContent = `${f.name}: نوع غير مدعوم.`; continue; }
      state.attachments.push(f);
    }
    renderUploads();
  }
  const zone = document.getElementById("uploadZone");
  const input = document.getElementById("uploadInput");
  if (zone && input) {
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("change", (e) => { addFiles(e.target.files); input.value = ""; });
    ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("drag"); }));
    zone.addEventListener("drop", (e) => { addFiles(e.dataTransfer.files); });
  }
})();

/* ---------- hero: one-shot prompt -> generation scene ---------- */
(() => {
  const card = document.getElementById("genCard");
  if (!card) return;
  const typed = document.getElementById("genTyped");
  const fill = document.getElementById("genFill");
  const status = document.getElementById("genStatus");
  const pct = document.getElementById("genPct");
  const stage = document.getElementById("genStage");
  const skeleton = document.getElementById("genSkeleton");
  const video = document.getElementById("genVideo");
  const play = document.getElementById("genPlay");
  const replay = document.getElementById("genReplay");
  const live = document.getElementById("genLive");
  const PROMPT = "ريل عمودي 15 ثانية لعلامة قهوة: عنوان عربي كبير، بخار متحرك فوق الكوب، والشعار في الخاتمة.";
  const PHASES = [
    { at: 0, label: "نكتب الستوري بورد…" },
    { at: 32, label: "نولّد الصوت العربي…" },
    { at: 62, label: "نرندر المشاهد…" },
    { at: 88, label: "نفحص ونلسّم MP4…" }
  ];
  let timers = [];
  let src = null;
  let poster = null;
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; };
  const wait = (ms) => new Promise((r) => { const t = setTimeout(r, ms); timers.push(t); });

  async function loadClip() {
    try {
      const res = await fetch("/media/showcase/manifest.json", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const first = (data.items || [])[0];
      if (first && first.src) { src = first.src; poster = first.poster || null; }
    } catch { /* leave src null */ }
  }

  function setProgress(p) {
    if (fill) fill.style.width = p + "%";
    if (pct) pct.textContent = Math.round(p) + "%";
    if (status) {
      const phase = PHASES.filter((x) => p >= x.at).pop();
      if (phase) status.textContent = phase.label;
    }
  }

  async function run() {
    clearAll();
    if (typed) typed.textContent = "";
    if (video) { video.classList.add("hidden"); try { video.pause(); } catch {} }
    if (play) play.classList.add("hidden");
    if (skeleton) skeleton.classList.remove("hidden");
    if (live) live.textContent = "مباشر";
    setProgress(0);
    if (!src) await loadClip();
    if (!timers.length && !typed) return;
    for (let i = 0; i < PROMPT.length; i++) {
      if (typed) typed.textContent = PROMPT.slice(0, i + 1);
      await wait(38);
    }
    if (status) status.textContent = "نقرأ الوصف…";
    for (const step of [12, 26, 44, 58, 71, 83, 94, 100]) {
      await wait(260);
      setProgress(step);
    }
    if (status) status.textContent = "جاهز";
    if (skeleton) skeleton.classList.add("hidden");
    if (src && video) {
      video.src = src;
      if (poster) video.poster = poster;
      video.classList.remove("hidden");
      if (play) play.classList.remove("hidden");
      video.muted = true;
      video.play().catch(() => {});
    } else if (stage) {
      const fb = document.createElement("div");
      fb.className = "showcase-fallback";
      fb.textContent = "فيديوك جاهز هنا";
      stage.appendChild(fb);
    }
  }

  if (play && video) {
    play.addEventListener("click", () => {
      video.muted = false;
      video.loop = false;
      video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
      play.classList.add("hidden");
    });
  }
  if (replay) replay.addEventListener("click", () => {
    const fb = stage && stage.querySelector(".showcase-fallback");
    if (fb) fb.remove();
    run();
  });

  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    if (typed) typed.textContent = PROMPT;
    setProgress(100);
    if (skeleton) skeleton.classList.add("hidden");
    if (status) status.textContent = "جاهز";
    loadClip().then(() => {
      if (src && video) { video.src = src; if (poster) video.poster = poster; video.classList.remove("hidden"); if (play) play.classList.remove("hidden"); }
    });
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { io.disconnect(); run(); } });
    }, { threshold: 0.25 });
    io.observe(card);
  }
})();

/* ---------- showcase gallery ---------- */
(() => {
  const grid = document.getElementById("showcaseGrid");
  if (!grid) return;
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';

  function fallbackCards() {
    const items = [
      { title: "إعلان ريل عمودي", subtitle: "هوك، مزايا، نتيجة، دعوة للتجربة" },
      { title: "تسويق منتج", subtitle: "كروت 3D وعداد أرقام عربي" },
      { title: "هوية متحركة", subtitle: "شعار، ألوان، خطوط، خاتمة" }
    ];
    items.forEach((it) => {
      const card = document.createElement("article");
      card.className = "showcase-card";
      const media = document.createElement("div");
      media.className = "showcase-media";
      const fb = document.createElement("div");
      fb.className = "showcase-fallback";
      fb.textContent = it.title;
      media.appendChild(fb);
      const body = document.createElement("div");
      body.className = "showcase-body";
      const h = document.createElement("h3"); h.textContent = it.title;
      const p = document.createElement("p"); p.textContent = it.subtitle;
      body.append(h, p);
      card.append(media, body);
      grid.appendChild(card);
    });
  }

  function openLightbox(item) {
    const box = document.createElement("div");
    box.className = "lightbox";
    const inner = document.createElement("div");
    inner.className = "lightbox-inner";
    const v = document.createElement("video");
    v.src = item.src;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    if (item.poster) v.poster = item.poster;
    const close = document.createElement("button");
    close.className = "lightbox-close";
    close.type = "button";
    close.setAttribute("aria-label", "إغلاق");
    close.textContent = "×";
    const shut = () => { try { v.pause(); } catch {} box.remove(); document.body.style.overflow = ""; };
    close.addEventListener("click", shut);
    box.addEventListener("click", (e) => { if (e.target === box) shut(); });
    inner.append(v, close);
    box.appendChild(inner);
    document.body.appendChild(box);
    document.body.style.overflow = "hidden";
  }

  function card(item) {
    const wrap = document.createElement("article");
    wrap.className = "showcase-card";
    if (item.ratio) wrap.dataset.ratio = item.ratio;
    const media = document.createElement("div");
    media.className = "showcase-media";
    const v = document.createElement("video");
    v.src = item.src;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = "none";
    if (item.poster) v.poster = item.poster;
    v.addEventListener("error", () => {
      const fb = document.createElement("div");
      fb.className = "showcase-fallback";
      fb.textContent = item.title || "نموذج";
      media.appendChild(fb);
      v.remove();
    });
    media.appendChild(v);
    if (item.ratio) {
      const badge = document.createElement("span");
      badge.className = "showcase-badge";
      badge.textContent = item.ratio;
      media.appendChild(badge);
    }
    const playBtn = document.createElement("button");
    playBtn.className = "showcase-play";
    playBtn.type = "button";
    playBtn.setAttribute("aria-label", "تشغيل");
    playBtn.innerHTML = ICON;
    playBtn.addEventListener("click", (e) => { e.stopPropagation(); openLightbox(item); });
    media.appendChild(playBtn);

    const body = document.createElement("div");
    body.className = "showcase-body";
    const h = document.createElement("h3"); h.textContent = item.title || "نموذج";
    const p = document.createElement("p"); p.textContent = item.subtitle || "";
    body.append(h, p);
    wrap.append(media, body);

    wrap.addEventListener("mouseenter", () => { v.play().catch(() => {}); });
    wrap.addEventListener("mouseleave", () => { try { v.pause(); v.currentTime = 0; } catch {} });
    wrap.addEventListener("click", () => openLightbox(item));
    return wrap;
  }

  (async () => {
    try {
      const res = await fetch("/media/showcase/manifest.json", { cache: "no-store" });
      const data = res.ok ? await res.json() : { items: [] };
      const items = Array.isArray(data.items) ? data.items.filter((i) => i && i.src) : [];
      if (!items.length) { fallbackCards(); return; }
      items.slice(0, 6).forEach((it) => grid.appendChild(card(it)));
    } catch { fallbackCards(); }
  })();
})();

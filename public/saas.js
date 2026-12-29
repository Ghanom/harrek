(function () {
  "use strict";

  const state = {
    supabaseUrl: "",
    anonKey: "",
    authDisabled: false,
    token: localStorage.getItem("kasso_token") || "",
    refreshToken: localStorage.getItem("kasso_refresh") || "",
    user: null,
    tenantId: null,
    jobs: [],
    projects: [],
    templates: [],
    pollTimer: null,
    streamReader: null,
  };

  const $ = (id) => document.getElementById(id);
  const els = {};

  function initEls() {
    Object.assign(els, {
      authScreen: $("authScreen"), app: $("app"),
      authTabs: document.querySelectorAll(".auth-tab"),
      authForms: document.querySelectorAll("[data-auth-panel]"),
      authForm: $("authForm"), authEmail: $("authEmail"), authPassword: $("authPassword"),
      authSubmit: $("authSubmit"), authMsg: $("authMsg"),
      signUpForm: $("signUpForm"), suEmail: $("suEmail"), suPassword: $("suPassword"), suPassword2: $("suPassword2"),
      suSubmit: $("suSubmit"), suMsg: $("suMsg"),
      recoverForm: $("recoverForm"), rcEmail: $("rcEmail"), rcSubmit: $("rcSubmit"), rcMsg: $("rcMsg"),
      resetForm: $("resetForm"), rsPassword: $("rsPassword"), rsPassword2: $("rsPassword2"), rsSubmit: $("rsSubmit"), rsMsg: $("rsMsg"),
      authHint: $("authHint"),
      userChip: $("userChip"), signOutBtn: $("signOutBtn"),
      newProjectBtn: $("newProjectBtn"), newProjectBtn2: $("newProjectBtn2"),
      newProjectModal: $("newProjectModal"), newProjectForm: $("newProjectForm"),
      npName: $("npName"), npBrief: $("npBrief"), npCategory: $("npCategory"),
      npTemplate: $("npTemplate"), npDuration: $("npDuration"), npAspect: $("npAspect"),
      npProject: $("npProject"), npAssets: $("npAssets"), npSubmit: $("npSubmit"), npMsg: $("npMsg"),
      detailModal: $("detailModal"), detailTitle: $("detailTitle"), detailBody: $("detailBody"),
      recentGrid: $("recentGrid"), projectsGrid: $("projectsGrid"), projectsEmpty: $("projectsEmpty"),
      statProjects: $("statProjects"), statDone: $("statDone"), statRunning: $("statRunning"), statFailed: $("statFailed"),
      brandForm: $("brandForm"), brandName: $("brandName"), brandTagline: $("brandTagline"),
      brandPrimary: $("brandPrimary"), brandSecondary: $("brandSecondary"), brandAccent: $("brandAccent"),
      brandMsg: $("brandMsg"),
    });
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>\"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  // ---- Supabase helpers ----
  async function supabase(path, opts) {
    opts = opts || {};
    const headers = Object.assign({ "Content-Type": "application/json", "apikey": state.anonKey }, opts.headers || {});
    const res = await fetch(state.supabaseUrl + path, Object.assign({}, opts, { headers }));
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { res, body };
  }

  function storeSession(access, refresh) {
    state.token = access || "";
    state.refreshToken = refresh || "";
    if (state.token) localStorage.setItem("kasso_token", state.token);
    else localStorage.removeItem("kasso_token");
    if (state.refreshToken) localStorage.setItem("kasso_refresh", state.refreshToken);
    else localStorage.removeItem("kasso_refresh");
  }

  function clearSession() {
    storeSession("", "");
    state.user = null;
  }

  function jwtExp(token) {
    try {
      const part = token.split(".")[1];
      const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
      return Number(json.exp || 0);
    } catch { return 0; }
  }

  async function refreshSession() {
    if (!state.refreshToken || state.authDisabled || !state.supabaseUrl) return false;
    const { res, body } = await supabase("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: state.refreshToken }),
    });
    if (!res.ok || !body || !body.access_token) {
      clearSession();
      return false;
    }
    storeSession(body.access_token, body.refresh_token || state.refreshToken);
    return true;
  }

  async function ensureToken() {
    if (state.authDisabled || !state.supabaseUrl) return true;
    if (!state.token) return false;
    const exp = jwtExp(state.token);
    const now = Math.floor(Date.now() / 1000);
    if (exp && exp - now < 60) {
      return refreshSession();
    }
    return true;
  }

  // ---- API helpers ----
  async function api(path, opts) {
    opts = opts || {};
    await ensureToken();
    const headers = Object.assign({}, opts.headers || {});
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    if (opts.body && !(opts.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    let res = await fetch(path, Object.assign({}, opts, { headers }));
    if (res.status === 401 && state.refreshToken && !state.authDisabled) {
      const ok = await refreshSession();
      if (ok) {
        const h2 = Object.assign({}, opts.headers || {});
        if (state.token) h2["Authorization"] = "Bearer " + state.token;
        if (opts.body && !(opts.body instanceof FormData)) h2["Content-Type"] = "application/json";
        res = await fetch(path, Object.assign({}, opts, { headers: h2 }));
      }
    }
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { res, body };
  }

  // ---- Config ----
  async function loadConfig() {
    const { body } = await api("/api/health");
    state.supabaseUrl = (body && body.supabase && body.supabase.url) || "";
    state.anonKey = (body && body.supabase && body.supabase.anonKey) || "";
    state.authDisabled = !!(body && body.authDisabled);
    state.templates = (body && body.options && body.options.templates) || [];
    populateTemplates();
  }

  // ---- Auth flows ----
  function showAuthTab(name) {
    els.authTabs.forEach((b) => b.classList.toggle("active", b.getAttribute("data-auth-tab") === name));
    document.querySelectorAll("[data-auth-panel]").forEach((f) => {
      f.hidden = f.getAttribute("data-auth-panel") !== name;
    });
    if (els.resetForm) els.resetForm.hidden = true;
  }

  async function loadUser() {
    if (state.authDisabled || !state.supabaseUrl) {
      state.user = { email: "dev@local", id: "dev" };
      state.tenantId = "dev";
      return true;
    }
    if (!state.token) return false;
    try {
      const res = await fetch(state.supabaseUrl + "/auth/v1/user", {
        headers: { "apikey": state.anonKey, "Authorization": "Bearer " + state.token },
      });
      if (!res.ok) { clearSession(); return false; }
      state.user = await res.json();
      return true;
    } catch {
      return false;
    }
  }

  function handleAuthHash() {
    const hash = window.location.hash || "";
    if (!hash || hash.length < 2) return false;
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const access = params.get("access_token");
    const refresh = params.get("refresh_token");
    const type = params.get("type");
    if (!access) return false;
    storeSession(access, refresh || state.refreshToken);
    // clean URL
    history.replaceState(null, "", window.location.pathname + window.location.search);
    if (type === "recovery") {
      showAuth();
      showAuthTab("recover");
      if (els.resetForm) els.resetForm.hidden = false;
      if (els.recoverForm) els.recoverForm.hidden = true;
      return true;
    }
    return true;
  }

  async function signIn(email, password) {
    if (!validEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (!password || password.length < 6) return { ok: false, error: "Password is too short." };
    if (state.authDisabled || !state.supabaseUrl) {
      state.token = "";
      localStorage.removeItem("kasso_token");
      return { ok: true, dev: true };
    }
    const { res, body } = await supabase("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok || !body || !body.access_token) {
      return { ok: false, error: (body && (body.error_description || body.msg || body.error)) || "Sign in failed" };
    }
    storeSession(body.access_token, body.refresh_token || "");
    return { ok: true };
  }

  async function signUp(email, password) {
    if (!validEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (!password || password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };
    if (state.authDisabled || !state.supabaseUrl) {
      return { ok: true, dev: true, message: "Dev mode: account created." };
    }
    const { res, body } = await supabase("/auth/v1/signup", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      return { ok: false, error: (body && (body.error_description || body.msg || body.error)) || "Sign up failed" };
    }
    if (body && body.access_token) {
      storeSession(body.access_token, body.refresh_token || "");
      return { ok: true, confirmed: true };
    }
    return { ok: true, confirmed: false, message: "Account created. Check your email to confirm your address." };
  }

  async function requestRecovery(email) {
    if (!validEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (state.authDisabled || !state.supabaseUrl) {
      return { ok: true, message: "Dev mode: recovery link sent (simulated)." };
    }
    const { res, body } = await supabase("/auth/v1/recover", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      return { ok: false, error: (body && (body.error_description || body.msg || body.error)) || "Recovery request failed" };
    }
    return { ok: true, message: "If the email exists, a reset link has been sent." };
  }

  async function resetPassword(password) {
    if (!password || password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };
    if (state.authDisabled || !state.supabaseUrl) {
      return { ok: true, message: "Dev mode: password updated." };
    }
    if (!state.token) return { ok: false, error: "Recovery session missing. Request a new reset link." };
    const { res, body } = await supabase("/auth/v1/user", {
      method: "PUT",
      headers: { "Authorization": "Bearer " + state.token },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      return { ok: false, error: (body && (body.error_description || body.msg || body.error)) || "Password update failed" };
    }
    return { ok: true, message: "Password updated. You can now sign in." };
  }

  function signOut() {
    clearSession();
    state.user = null;
    showAuth();
  }

  function showAuth() {
    els.authScreen.hidden = false;
    els.app.hidden = true;
    if (state.authDisabled || !state.supabaseUrl) {
      els.authHint.textContent = "Dev mode: authentication is disabled. Sign in to continue.";
    } else {
      els.authHint.textContent = "";
    }
    showAuthTab("signin");
  }

  function showApp() {
    els.authScreen.hidden = true;
    els.app.hidden = false;
    els.userChip.textContent = (state.user && (state.user.email || state.user.id)) || "user";
    refreshAll();
  }

  // ---- Templates ----
  const TEMPLATE_LABELS = {
    premium_product_showcase: "Premium Product Showcase",
    product_reveal: "Product Reveal",
    saas_dashboard_demo: "SaaS Dashboard Demo",
    saas_explainer: "SaaS Explainer",
    premium_kinetic_typography: "Premium Kinetic Typography",
    animated_statistics: "Animated Statistics",
    corporate_brand_intro: "Corporate Brand Intro",
    offer_announcement: "Offer Announcement",
  };

  function populateTemplates() {
    const ids = Object.keys(TEMPLATE_LABELS);
    els.npTemplate.innerHTML = ids.map((id) => `<option value="${id}">${TEMPLATE_LABELS[id]}</option>`).join("");
  }

  function populateProjects() {
    const opts = ['<option value="">No project</option>'].concat(
      state.projects.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name || p.id)}</option>`)
    );
    if (els.npProject) els.npProject.innerHTML = opts.join("");
  }

  // ---- Data ----
  async function loadProjects() {
    const { res, body } = await api("/api/projects");
    if (!res.ok) return;
    state.projects = (body && body.projects) || [];
    populateProjects();
  }

  async function loadJobs() {
    const { res, body } = await api("/api/jobs");
    if (!res.ok) return;
    state.jobs = (body && body.jobs) || [];
    renderJobs();
    updateStats();
  }

  async function refreshAll() {
    await Promise.all([loadProjects(), loadJobs(), loadBrand()]);
  }

  function updateStats() {
    const total = state.jobs.length;
    const done = state.jobs.filter((j) => j.status === "completed" || j.status === "done").length;
    const running = state.jobs.filter((j) => j.status === "queued" || j.status === "running" || j.status === "processing").length;
    const failed = state.jobs.filter((j) => j.status === "failed").length;
    els.statProjects.textContent = state.projects.length || total;
    els.statDone.textContent = done;
    els.statRunning.textContent = running;
    els.statFailed.textContent = failed;
  }

  function statusBadge(status) {
    const s = (status || "").toLowerCase();
    let cls = "badge-queued";
    if (s === "completed" || s === "done") cls = "badge-done";
    else if (s === "failed") cls = "badge-failed";
    else if (s === "running" || s === "processing") cls = "badge-running";
    return `<span class="badge ${cls}">${escapeHtml(status || "queued")}</span>`;
  }

  function cardHtml(j) {
    const brief = j.brief || (j.options && j.options.brief) || "";
    const template = (j.options && j.options.template) || j.template || "job";
    return `
      <div class="project-card" data-id="${escapeHtml(j.id)}">
        <div class="card-title">${escapeHtml(j.id.slice(0, 8))} · ${escapeHtml(template)}</div>
        <div class="card-brief">${escapeHtml(brief || "No description")}</div>
        <div class="card-meta">
          ${statusBadge(j.status)}
          <span>${escapeHtml(String((j.options && j.options.duration) || j.duration || "?"))}s</span>
        </div>
      </div>`;
  }

  function renderJobs() {
    const html = state.jobs.map(cardHtml).join("");
    els.recentGrid.innerHTML = html || `<p class="empty">No projects yet. Create your first one.</p>`;
    els.projectsGrid.innerHTML = html || "";
    els.projectsEmpty.hidden = state.jobs.length > 0;
    document.querySelectorAll(".project-card").forEach((c) => {
      c.addEventListener("click", () => openDetail(c.getAttribute("data-id")));
    });
  }

  // ---- New project ----
  function openNewProject() {
    els.npMsg.textContent = "";
    els.npMsg.className = "form-msg";
    els.newProjectModal.hidden = false;
  }
  function closeModals() {
    els.newProjectModal.hidden = true;
    els.detailModal.hidden = true;
    if (state.streamReader) { try { state.streamReader.cancel(); } catch {} state.streamReader = null; }
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
  }
  document.addEventListener("click", (e) => {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute("data-close")) closeModals();
    if (e.target && e.target.classList && e.target.classList.contains("modal-backdrop")) closeModals();
  });

  async function submitNewProject(ev) {
    ev.preventDefault();
    els.npSubmit.disabled = true;
    els.npMsg.textContent = "Creating project...";
    els.npMsg.className = "form-msg";
    try {
      const form = new FormData();
      form.append("brief", els.npBrief.value.trim());
      form.append("duration", els.npDuration.value);
      form.append("aspect", els.npAspect.value);
      form.append("template", els.npTemplate.value);
      form.append("name", els.npName.value.trim());
      if (els.npProject && els.npProject.value) form.append("projectId", els.npProject.value);
      if (els.npAssets.files && els.npAssets.files.length) {
        for (const f of els.npAssets.files) form.append("attachments", f);
      }
      const { res, body } = await api("/api/jobs", { method: "POST", body: form });
      if (!res.ok) {
        els.npMsg.textContent = (body && body.error) || "Failed to create project";
        els.npMsg.className = "form-msg error";
        return;
      }
      els.npMsg.textContent = "Project created. Generation started.";
      els.npMsg.className = "form-msg success";
      closeModals();
      await loadJobs();
      openDetail(body.id);
    } catch (err) {
      els.npMsg.textContent = "Network error";
      els.npMsg.className = "form-msg error";
    } finally {
      els.npSubmit.disabled = false;
    }
  }

  // ---- Detail / realtime updates ----
  async function openDetail(id) {
    els.detailTitle.textContent = "Project " + id.slice(0, 8);
    els.detailBody.innerHTML = `<p class="muted">Loading…</p>`;
    els.detailModal.hidden = false;
    await refreshDetail(id);
    watchJob(id);
  }

  function renderDetail(job) {
    const brief = (job.request && job.request.brief) || (job.options && job.options.brief) || "";
    const duration = (job.options && job.options.duration) || job.duration || "?";
    const aspect = (job.options && job.options.aspect) || job.aspect || "?";
    const template = (job.options && job.options.template) || job.template || (job.scenes && job.scenes[0] && job.scenes[0].professional_template) || "—";
    const steps = (job.steps || []).map((s) => `<li><span>${escapeHtml(s.id)}</span><span class="st">${escapeHtml(s.status)}</span></li>`).join("");
    const progress = typeof job.progress === "number" && Number.isFinite(job.progress)
      ? Math.max(0, Math.min(100, Math.round(job.progress)))
      : 0;
    let mediaHtml = "";
    if (job.status === "completed" || job.status === "done") {
      mediaHtml = `
        <video class="detail-video" controls src="/media/${encodeURIComponent(job.id)}/final.mp4"></video>
        <div class="detail-actions">
          <a class="btn btn-primary" href="/media/${encodeURIComponent(job.id)}/final.mp4" download>Download MP4</a>
          <a class="btn btn-ghost" href="/media/${encodeURIComponent(job.id)}/poster.jpg" download>Poster</a>
          <a class="btn btn-ghost" href="/media/${encodeURIComponent(job.id)}/contact-sheet.jpg" download>Contact sheet</a>
        </div>`;
    } else if (job.status === "failed") {
      mediaHtml = `<p class="form-msg error">${escapeHtml(job.error || "Generation failed")}</p>`;
    } else {
      mediaHtml = `<div class="progress-bar"><span style="width:${progress}%"></span></div><p class="muted">Status: ${escapeHtml(job.status || "queued")} — ${progress}%</p>`;
    }
    els.detailBody.innerHTML = `
      <div class="detail-meta">
        <div><span>Status</span><strong>${escapeHtml(job.status || "queued")}</strong></div>
        <div><span>Duration</span><strong>${escapeHtml(String(duration))}s</strong></div>
        <div><span>Aspect</span><strong>${escapeHtml(String(aspect))}</strong></div>
        <div><span>Template</span><strong>${escapeHtml(String(template))}</strong></div>
      </div>
      <p class="muted" style="margin-bottom:12px">${escapeHtml(brief)}</p>
      ${mediaHtml}
      ${steps ? `<ul class="steps">${steps}</ul>` : ""}
    `;
  }

  async function refreshDetail(id) {
    const { res, body } = await api("/api/jobs/" + encodeURIComponent(id));
    if (!res.ok) {
      els.detailBody.innerHTML = `<p class="form-msg error">Failed to load project.</p>`;
      return;
    }
    renderDetail(body.job);
    const job = body.job;
    if (job.status && !["completed", "done", "failed", "cancelled"].includes(String(job.status).toLowerCase())) {
      if (state.pollTimer) clearTimeout(state.pollTimer);
      state.pollTimer = setTimeout(() => refreshDetail(id), 3000);
    }
  }

  function parseSseChunk(buffer, onEvent) {
    const parts = buffer.split("\n\n");
    const rest = parts.pop();
    for (const part of parts) {
      const lines = part.split("\n");
      let data = "";
      for (const line of lines) {
        if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) {
        try { onEvent(JSON.parse(data)); } catch {}
      }
    }
    return rest;
  }

  async function watchJob(id) {
    if (state.streamReader) { try { state.streamReader.cancel(); } catch {} state.streamReader = null; }
    try {
      const res = await fetch("/api/jobs/" + encodeURIComponent(id) + "/events", {
        headers: state.token ? { "Authorization": "Bearer " + state.token } : {},
      });
      if (!res.ok || !res.body) throw new Error("sse unavailable");
      const reader = res.body.getReader();
      state.streamReader = reader;
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = parseSseChunk(buffer, (payload) => {
          // merge into a minimal job-like object for rendering
          renderDetail(payload);
        });
      }
    } catch {
      // Fallback to polling is already handled by refreshDetail timers.
    }
  }

  // ---- Brand ----
  async function loadBrand() {
    const { res, body } = await api("/api/brand");
    if (!res.ok) return;
    const b = body.brand || {};
    els.brandName.value = b.name || "";
    els.brandTagline.value = b.tagline || "";
    if (b.colors) {
      els.brandPrimary.value = b.colors.primary || "#1F51FF";
      els.brandSecondary.value = b.colors.secondary || "#0A0F1F";
      els.brandAccent.value = b.colors.accent || "#4F7CFF";
    }
  }
  async function saveBrand(ev) {
    ev.preventDefault();
    els.brandMsg.textContent = "Saving…";
    els.brandMsg.className = "form-msg";
    const payload = {
      name: els.brandName.value.trim(),
      tagline: els.brandTagline.value.trim(),
      colors: { primary: els.brandPrimary.value, secondary: els.brandSecondary.value, accent: els.brandAccent.value },
    };
    const { res, body } = await api("/api/brand", { method: "PUT", body: JSON.stringify(payload) });
    if (!res.ok) { els.brandMsg.textContent = (body && body.error) || "Save failed"; els.brandMsg.className = "form-msg error"; return; }
    els.brandMsg.textContent = "Brand kit saved.";
    els.brandMsg.className = "form-msg success";
  }

  // ---- Views ----
  function switchView(name) {
    document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== "view-" + name; });
    document.querySelectorAll(".nav-btn").forEach((b) => { b.classList.toggle("active", b.getAttribute("data-view") === name); });
  }

  // ---- Init ----
  async function init() {
    initEls();
    await loadConfig();

    const recovered = handleAuthHash();

    // auth tabs
    els.authTabs.forEach((b) => {
      b.addEventListener("click", () => showAuthTab(b.getAttribute("data-auth-tab")));
    });

    // sign in
    els.authForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      els.authSubmit.disabled = true;
      els.authMsg.textContent = "";
      const r = await signIn(els.authEmail.value.trim(), els.authPassword.value);
      els.authSubmit.disabled = false;
      if (!r.ok) { els.authMsg.textContent = r.error; return; }
      const ok = await loadUser();
      if (!ok && !state.authDisabled) { els.authMsg.textContent = "Could not load user"; return; }
      showApp();
    });

    // sign up
    if (els.signUpForm) {
      els.signUpForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        els.suSubmit.disabled = true;
        els.suMsg.textContent = "";
        if (els.suPassword.value !== els.suPassword2.value) {
          els.suMsg.textContent = "Passwords do not match.";
          els.suMsg.className = "form-msg error";
          els.suSubmit.disabled = false;
          return;
        }
        const r = await signUp(els.suEmail.value.trim(), els.suPassword.value);
        els.suSubmit.disabled = false;
        els.suMsg.textContent = r.message || (r.ok ? "Account created." : r.error);
        els.suMsg.className = r.ok ? "form-msg success" : "form-msg error";
        if (r.ok && r.confirmed) {
          const ok = await loadUser();
          if (ok || state.authDisabled) showApp();
        }
      });
    }

    // recover request
    if (els.recoverForm) {
      els.recoverForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        els.rcSubmit.disabled = true;
        els.rcMsg.textContent = "";
        const r = await requestRecovery(els.rcEmail.value.trim());
        els.rcSubmit.disabled = false;
        els.rcMsg.textContent = r.message || r.error;
        els.rcMsg.className = r.ok ? "form-msg success" : "form-msg error";
      });
    }

    // reset password
    if (els.resetForm) {
      els.resetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        els.rsSubmit.disabled = true;
        els.rsMsg.textContent = "";
        if (els.rsPassword.value !== els.rsPassword2.value) {
          els.rsMsg.textContent = "Passwords do not match.";
          els.rsMsg.className = "form-msg error";
          els.rsSubmit.disabled = false;
          return;
        }
        const r = await resetPassword(els.rsPassword.value);
        els.rsSubmit.disabled = false;
        els.rsMsg.textContent = r.message || r.error;
        els.rsMsg.className = r.ok ? "form-msg success" : "form-msg error";
        if (r.ok) {
          clearSession();
          showAuthTab("signin");
        }
      });
    }

    els.signOutBtn.addEventListener("click", signOut);
    els.newProjectBtn.addEventListener("click", openNewProject);
    els.newProjectBtn2.addEventListener("click", openNewProject);
    els.newProjectForm.addEventListener("submit", submitNewProject);
    els.brandForm.addEventListener("submit", saveBrand);
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.addEventListener("click", () => switchView(b.getAttribute("data-view")));
    });

    if (recovered) {
      const ok = await loadUser();
      if (ok) { showApp(); return; }
    }

    if (state.authDisabled || !state.supabaseUrl) {
      await loadUser();
      showApp();
    } else {
      const ok = await loadUser();
      if (ok && state.token) showApp();
      else showAuth();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
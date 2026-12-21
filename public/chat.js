/* Harrek — chat-only studio (ar / fr / en). Vanilla JS, no build step. All dynamic strings inserted via textContent. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------- i18n ----------
  const I18N = {
    ar: {
      "brand": "حرّك", "nav.works": "أعمال سابقة", "nav.skills": "المهارات", "lang.aria": "تغيير اللغة",
      "meta.title": "حرّك — استوديو موشن جرافيك بالشات",
      "meta.desc": "اكتب واش تحب تشوف، وحرّك يخرجلك فيديو موشن جرافيك عربي جاهز للنشر: يكتب المشاهد، يحضّر الصوت، يرندر، ويدمج.",
      "intro.title": 'قولنا واش تحب <span class="mark">تشوف</span> في الفيديو،<br />ونخدموه عليك.',
      "intro.lead": "بلا فورمات، بلا إعدادات معقدة. اكتب فكرتك بالدارجة ولا بالفصحى، وحطّ الملفات اللي عندك. الباقي يتولّد.",
      "intro.trust": "بلا حساب، بلا بطاقة. الفيديو تاعك يرجعلك.",
      "starter.coffee": "إشهار قهوة 15 ثانية", "starter.coffee.prompt": "إشهار 15 ثانية لمقهى مختص في البليدة، ألوان كراميل دافية، دارجة بيضاء.",
      "starter.app": "ريل لتطبيق توصيل", "starter.app.prompt": "ريل 30 ثانية لتطبيق توصيل أكل، نبرة شبابية، ألوان دافية.",
      "starter.three": "فيديو 3D بالبليندر", "starter.three.prompt": "إشهار 3D لمحل قهوة في البليدة.",
      "composer.label": "واش تحب تصنع؟", "composer.ph": "اكتب فكرتك هنا… مثلاً: إشهار 20 ثانية لمحل حلويات في البليدة، ألوان دافية.",
      "composer.add": "أضف ملفات", "composer.send": "أرسل",
      "dock.hint": "الرندر ياخذ من 2 حتى 10 دقايق. تنجم تسكّر الصفحة وترجع، نلقاو طلبك.", "close": "إغلاق",
      "opts.title": "إعدادات الفيديو", "opts.aspect": "المقاس", "opts.portrait": "عمودي 9:16", "opts.square": "مربع 1:1", "opts.landscape": "أفقي 16:9",
      "opts.duration": "المدة", "opts.d10": "10 ثواني", "opts.d15": "15 ثانية", "opts.d30": "30 ثانية", "opts.d45": "45 ثانية",
      "opts.size": "حجم الفيديو", "opts.r720": "720p · أخفّ وأسرع", "opts.r1080": "1080p · أوضح",
      "opts.sound": "الصوت والصورة", "opts.voice": "تعليق صوتي", "opts.subtitles": "سابتايتل", "opts.music": "موسيقى",
      "opts.note": "إذا ما بدّلتش شي، نحترمو واش كتبت في البرومبت (مثلاً «15 ثانية» ولا «أفقي»).",
      "skills.title": "سلك المهارات", "skills.imp.name": "Impeccable — تصميم وواجهات", "skills.imp.desc": "مهارة تصميم الواجهات من impeccable.style: تايبوغرافي، تباين، حركة هادفة، بلا شكل AI مكرر.",
      "skills.note": "المهارات قواعد تصميم وتفكير يتبعها الاستوديو في كل فيديو. وصّل مهارة جديدة بملف <code>SKILL.md</code> ولا بالتعليمات مباشرة.",
      "skills.plug": "وصّل مهارة", "skills.namePh": "اسم المهارة (مثلاً: هوية دافية)", "skills.pick": "اختر ملف SKILL.md", "skills.none": "ما اخترت شي",
      "skills.contentPh": "أو الصق التعليمات هنا…", "skills.add": "اربط المهارة", "skills.builtin": "· أساسية", "skills.added": "مهارة مضافة",
      "skills.toggle": "فعّل المهارة", "skills.delete": "احذف", "skills.loadErr": "ما قدرناش نجيبو المهارات. تحقق من الاتصال.",
      "skills.fileBig": "الملف كبير بزاف (الحد 60 كيلوبايت).", "skills.fileLoaded": "تحمّل الملف. زيد اسم واربط.",
      "skills.needName": "اكتب اسم المهارة.", "skills.needContent": "المحتوى قصير. اختَر ملف SKILL.md ولا الصق التعليمات.",
      "skills.linking": "نربطو المهارة…", "skills.ready": "ربطنا المهارة. راهي مفعّلة على الفيديوهات الجايين.", "skills.addErr": "ما قدرناش نضيفو المهارة.",
      "gallery.title": "أعمال سابقة", "gallery.empty": "الأعمال راهم يتجهزو.",
      "steps.plan": "نفهم طلبك ونكتب الفكرة", "steps.voice": "نحضّرو التعليق الصوتي", "steps.build": "نرسمو المشاهد", "steps.render": "نرندر المشاهد", "steps.edit": "نركّبو الفيديو", "steps.check": "نتأكدو من الجودة", "steps.deliver": "نجهّزو الفيديو",
      "steps3d.plan": "نفهم طلبك ونحضّرو المشهد", "steps3d.render": "نرندر المشهد ثلاثي الأبعاد", "steps3d.deliver": "نجهّزو الفيديو",
      "bot.start": "على راسي، بديت.", "bot.start3d": "على راسي، بديت المشهد 3D.", "bot.done": "الفيديو واجد!",
      "bot.failed": "ما قدرناش نكمّلو الفيديو.", "bot.failedHint": "وقع مشكل في الرندر. جرّب مرة أخرى، وإذا عاود نفس المشكل بدّل وصف المشهد شوية.",
      "bot.again": "تبغي تبدّل حاجة؟ اكتب طلب جديد في الشات.", "bot.sendFail": "تعذّر إرسال الطلب.",
      "reverse.prompt": "اعكس هاد الفيديو", "restore.brief": "طلبي",
      "aspect.short.portrait": "عمودي", "aspect.short.square": "مربع", "aspect.short.landscape": "أفقي", "dur.short": "{n} ث",
      "result.ready": "جاهز للنشر", "result.download": "حمّل الفيديو",
      "file.tooBig": "«{name}» أكبر من 25 ميغا، ما قدرناش نزيدوه.", "file.badType": "نوع «{name}» ما مدعومش.",
      "err.rate": "تم تجاوز الحد. أعد المحاولة بعد {s} ثانية.", "err.generic": "ما قدرناش نبعثو الطلب.", "chip.remove": "احذف {name}",
    },
    fr: {
      "brand": "Harrek", "nav.works": "Exemples", "nav.skills": "Skills", "lang.aria": "Changer de langue",
      "meta.title": "Harrek — studio de motion design par chat",
      "meta.desc": "Écris ce que tu veux voir, Harrek produit ta vidéo motion design prête à publier : storyboard, voix off, rendu, montage.",
      "intro.title": 'Dis-nous ce que tu veux <span class="mark">voir</span>,<br />on s\'occupe du reste.',
      "intro.lead": "Pas de formulaire, pas de réglages compliqués. Écris ton idée en français, en arabe ou en anglais, joins tes fichiers. Le reste se génère tout seul.",
      "intro.trust": "Sans compte, sans carte. Ta vidéo reste à toi.",
      "starter.coffee": "Spot café, 15 s", "starter.coffee.prompt": "Spot publicitaire de 15 secondes pour un café de spécialité à Blida, tons caramel chauds.",
      "starter.app": "Reel pour une app de livraison", "starter.app.prompt": "Reel de 30 secondes pour une app de livraison de repas, ton jeune, couleurs chaudes.",
      "starter.three": "Vidéo 3D (Blender)", "starter.three.prompt": "Spot 3D pour un café à Blida.",
      "composer.label": "Que veux-tu créer ?", "composer.ph": "Écris ton idée ici…",
      "composer.add": "Ajouter des fichiers", "composer.send": "Envoyer",
      "dock.hint": "Le rendu prend 2 à 10 minutes. Tu peux fermer la page et revenir, on retrouve ta demande.", "close": "Fermer",
      "opts.title": "Réglages de la vidéo", "opts.aspect": "Format", "opts.portrait": "Vertical 9:16", "opts.square": "Carré 1:1", "opts.landscape": "Horizontal 16:9",
      "opts.duration": "Durée", "opts.d10": "10 secondes", "opts.d15": "15 secondes", "opts.d30": "30 secondes", "opts.d45": "45 secondes",
      "opts.size": "Taille de la vidéo", "opts.r720": "720p · plus léger et rapide", "opts.r1080": "1080p · plus net",
      "opts.sound": "Son et image", "opts.voice": "Voix off", "opts.subtitles": "Sous-titres", "opts.music": "Musique",
      "opts.note": "Si tu ne touches à rien, on suit ce que tu écris dans le prompt (par ex. « 15 secondes » ou « horizontal »).",
      "skills.title": "Skills", "skills.imp.name": "Impeccable — design et interface", "skills.imp.desc": "Règles de design d'interface d'impeccable.style : typographie, contraste, mouvement utile, sans look IA générique.",
      "skills.note": "Les skills sont des règles de design et de réflexion que le studio suit pour chaque vidéo. Branche-en un nouveau avec un fichier <code>SKILL.md</code> ou en collant tes consignes.",
      "skills.plug": "Brancher un skill", "skills.namePh": "Nom du skill (ex. : palette chaude)", "skills.pick": "Choisir un fichier SKILL.md", "skills.none": "Aucun fichier choisi",
      "skills.contentPh": "Ou colle les consignes ici…", "skills.add": "Brancher le skill", "skills.builtin": "· inclus", "skills.added": "Skill ajouté",
      "skills.toggle": "Activer le skill", "skills.delete": "Supprimer", "skills.loadErr": "Impossible de charger les skills. Vérifie la connexion.",
      "skills.fileBig": "Fichier trop lourd (60 Ko max).", "skills.fileLoaded": "Fichier chargé. Ajoute un nom et branche-le.",
      "skills.needName": "Donne un nom au skill.", "skills.needContent": "Contenu trop court. Choisis un SKILL.md ou colle les consignes.",
      "skills.linking": "Branchement…", "skills.ready": "Skill branché. Il s'applique aux prochaines vidéos.", "skills.addErr": "Impossible d'ajouter le skill.",
      "gallery.title": "Réalisations", "gallery.empty": "Les exemples arrivent bientôt.",
      "steps.plan": "On comprend ta demande et on écrit l'idée", "steps.voice": "On prépare la voix off", "steps.build": "On dessine les scènes", "steps.render": "On rend les scènes", "steps.edit": "On monte la vidéo", "steps.check": "On vérifie la qualité", "steps.deliver": "On prépare le fichier",
      "steps3d.plan": "On prépare la scène 3D", "steps3d.render": "On rend la scène 3D", "steps3d.deliver": "On prépare le fichier",
      "bot.start": "C'est parti, je m'y mets.", "bot.start3d": "C'est parti pour la scène 3D.", "bot.done": "Ta vidéo est prête !",
      "bot.failed": "On n'a pas pu terminer la vidéo.", "bot.failedHint": "Un souci pendant le rendu. Réessaie dans un instant, ou reformule la description si ça revient.",
      "bot.again": "Tu veux changer quelque chose ? Écris une nouvelle demande dans le chat.", "bot.sendFail": "L'envoi a échoué.",
      "reverse.prompt": "Recrée cette vidéo", "restore.brief": "Ma demande",
      "aspect.short.portrait": "Vertical", "aspect.short.square": "Carré", "aspect.short.landscape": "Horizontal", "dur.short": "{n} s",
      "result.ready": "Prêt à publier", "result.download": "Télécharger la vidéo",
      "file.tooBig": "« {name} » dépasse 25 Mo, impossible de l'ajouter.", "file.badType": "Le type de « {name} » n'est pas accepté.",
      "err.rate": "Limite atteinte. Réessaie dans {s} secondes.", "err.generic": "Impossible d'envoyer la demande.", "chip.remove": "Supprimer {name}",
    },
    en: {
      "brand": "Harrek", "nav.works": "Examples", "nav.skills": "Skills", "lang.aria": "Change language",
      "meta.title": "Harrek — motion design studio over chat",
      "meta.desc": "Type what you want to see, Harrek makes your publish-ready motion design video: storyboard, voice-over, render, edit.",
      "intro.title": 'Tell us what you want to <span class="mark">see</span>,<br />we handle the rest.',
      "intro.lead": "No forms, no fussy settings. Write your idea in English, Arabic or French, attach your files. Everything else is generated for you.",
      "intro.trust": "No account, no card. Your video is yours.",
      "starter.coffee": "15-second coffee spot", "starter.coffee.prompt": "15-second ad for a specialty coffee shop in Blida, warm caramel palette.",
      "starter.app": "Reel for a delivery app", "starter.app.prompt": "30-second reel for a food delivery app, young tone, warm colors.",
      "starter.three": "3D video (Blender)", "starter.three.prompt": "3D spot for a coffee shop in Blida.",
      "composer.label": "What do you want to make?", "composer.ph": "Type your idea here…",
      "composer.add": "Add files", "composer.send": "Send",
      "dock.hint": "Rendering takes 2 to 10 minutes. You can close the page and come back, we keep your request.", "close": "Close",
      "opts.title": "Video settings", "opts.aspect": "Format", "opts.portrait": "Vertical 9:16", "opts.square": "Square 1:1", "opts.landscape": "Horizontal 16:9",
      "opts.duration": "Duration", "opts.d10": "10 seconds", "opts.d15": "15 seconds", "opts.d30": "30 seconds", "opts.d45": "45 seconds",
      "opts.size": "Video size", "opts.r720": "720p · lighter and faster", "opts.r1080": "1080p · sharper",
      "opts.sound": "Sound and picture", "opts.voice": "Voice-over", "opts.subtitles": "Subtitles", "opts.music": "Music",
      "opts.note": "Leave them alone and we follow what you write in the prompt (e.g. “15 seconds” or “horizontal”).",
      "skills.title": "Skills", "skills.imp.name": "Impeccable — design and interface", "skills.imp.desc": "Interface design rules from impeccable.style: typography, contrast, purposeful motion, no generic AI look.",
      "skills.note": "Skills are design and thinking rules the studio follows for every video. Plug in a new one with a <code>SKILL.md</code> file or by pasting your instructions.",
      "skills.plug": "Plug in a skill", "skills.namePh": "Skill name (e.g. warm palette)", "skills.pick": "Choose a SKILL.md file", "skills.none": "No file chosen",
      "skills.contentPh": "Or paste the instructions here…", "skills.add": "Plug in the skill", "skills.builtin": "· built in", "skills.added": "Added skill",
      "skills.toggle": "Toggle skill", "skills.delete": "Remove", "skills.loadErr": "Could not load skills. Check your connection.",
      "skills.fileBig": "File is too big (60 KB max).", "skills.fileLoaded": "File loaded. Add a name and plug it in.",
      "skills.needName": "Give the skill a name.", "skills.needContent": "Content is too short. Pick a SKILL.md or paste the instructions.",
      "skills.linking": "Plugging in…", "skills.ready": "Skill plugged in. It applies to your next videos.", "skills.addErr": "Could not add the skill.",
      "gallery.title": "Previous work", "gallery.empty": "Examples are on their way.",
      "steps.plan": "Reading your request and writing the idea", "steps.voice": "Preparing the voice-over", "steps.build": "Drawing the scenes", "steps.render": "Rendering the scenes", "steps.edit": "Editing the video", "steps.check": "Checking the quality", "steps.deliver": "Preparing the file",
      "steps3d.plan": "Setting up the 3D scene", "steps3d.render": "Rendering the 3D scene", "steps3d.deliver": "Preparing the file",
      "bot.start": "On it, starting now.", "bot.start3d": "On it, starting the 3D scene.", "bot.done": "Your video is ready!",
      "bot.failed": "We couldn't finish the video.", "bot.failedHint": "Something went wrong during the render. Try again in a moment, or reword the description if it keeps happening.",
      "bot.again": "Want to change something? Type a new request in the chat.", "bot.sendFail": "Could not send your request.",
      "reverse.prompt": "Recreate this video", "restore.brief": "My request",
      "aspect.short.portrait": "Vertical", "aspect.short.square": "Square", "aspect.short.landscape": "Horizontal", "dur.short": "{n}s",
      "result.ready": "Ready to post", "result.download": "Download video",
      "file.tooBig": "“{name}” is over 25 MB, we can't add it.", "file.badType": "The type of “{name}” is not supported.",
      "err.rate": "Limit reached. Try again in {s} seconds.", "err.generic": "Could not send your request.", "chip.remove": "Remove {name}",
    },
  };
  const LANGS = ["ar", "fr", "en"];
  let lang = "ar";
  try {
    const saved = localStorage.getItem("harrek_lang");
    if (saved && LANGS.includes(saved)) lang = saved;
    else {
      const nav = String(navigator.language || "ar").slice(0, 2).toLowerCase();
      if (LANGS.includes(nav)) lang = nav;
    }
  } catch {}
  function t(key, vars) {
    let s = (I18N[lang] && I18N[lang][key]) ?? I18N.ar[key] ?? key;
    if (vars) Object.keys(vars).forEach((k) => { s = s.replace(`{${k}}`, String(vars[k])); });
    return s;
  }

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
    bots: [], // { rows: Map(id -> {li, txt}) }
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
  const ICON_CHECK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.4l2.3 2.3 4.7-5.2"/></svg>';
  const ICON_PLUG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0V8zM12 18v4"/></svg>';
  const isVideo = (f) => String(f?.type || "").startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(String(f?.name || ""));

  // ---------- language ----------
  function applyLang() {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = t("meta.title");
    const md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", t("meta.desc"));
    $$("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
    $$("[data-i18n-html]").forEach((n) => { n.innerHTML = t(n.dataset.i18nHtml); });
    $$("[data-i18n-ph]").forEach((n) => { n.setAttribute("placeholder", t(n.dataset.i18nPh)); });
    $$("[data-i18n-aria]").forEach((n) => { n.setAttribute("aria-label", t(n.dataset.i18nAria)); });
    $$("[data-i18n-title]").forEach((n) => { n.setAttribute("title", t(n.dataset.i18nTitle)); });
    $("#langCode").textContent = lang.toUpperCase();
    $("#langBtn").setAttribute("aria-label", t("lang.aria"));
    $$("#langMenu button").forEach((b) => b.setAttribute("aria-checked", b.dataset.lang === lang ? "true" : "false"));
    // starter prompts follow the language
    $$(".starter").forEach((b) => { b.dataset.prompt = t("starter." + b.dataset.starter + ".prompt"); });
    renderOpts();
    if (state.skills.length) renderSkills();
    if (galleryItems) renderGallery();
    state.bots.forEach((ui) => {
      ui.rows.forEach(({ txt }, id) => { txt.textContent = t(stepKey(ui.threeD, id)); });
      if (ui.leadKey) ui.lead.textContent = t(ui.leadKey);
    });
  }
  function stepKey(threeD, id) { return threeD ? "steps3d." + id : "steps." + id; }
  const langBtn = $("#langBtn"), langMenu = $("#langMenu");
  function closeLangMenu() { langMenu.hidden = true; langBtn.setAttribute("aria-expanded", "false"); }
  langBtn.addEventListener("click", () => {
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".lang-wrap")) closeLangMenu(); });
  $$("#langMenu button").forEach((b) => b.addEventListener("click", () => {
    lang = b.dataset.lang;
    try { localStorage.setItem("harrek_lang", lang); } catch {}
    closeLangMenu();
    applyLang();
  }));

  // ---------- options UI ----------
  function saveOpts() { try { localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch {} }
  function renderOpts() {
    $("#optsLabel").textContent = `${t("aspect.short." + state.opts.aspect)} · ${t("dur.short", { n: state.opts.duration })} · ${state.opts.resolution}p`;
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

  // ---------- sheets ----------
  function openSheet(id) {
    const s = document.getElementById(id);
    if (!s) return;
    closeLangMenu();
    s.hidden = false;
    if (id === "optsSheet") $("#optsBtn").setAttribute("aria-expanded", "true");
    const closeBtn = s.querySelector(".sheet-close");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeSheets() {
    $$(".sheet").forEach((s) => { s.hidden = true; });
    $("#optsBtn").setAttribute("aria-expanded", "false");
  }
  $$("[data-close-sheet]").forEach((n) => n.addEventListener("click", closeSheets));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeSheets(); closeLangMenu(); }
  });
  $("#optsBtn").addEventListener("click", () => openSheet("optsSheet"));
  $("#openSkills").addEventListener("click", () => { openSheet("skillsSheet"); loadSkills(); });
  $("#openShowcase").addEventListener("click", () => { openSheet("showcaseSheet"); loadGallery(); });

  // ---------- attachments (+) ----------
  const MAX_FILES = 20, MAX_SIZE = 25 * 1024 * 1024;
  function allowedFile(f) {
    const type = String(f.type || "").toLowerCase(), n = String(f.name || "").toLowerCase();
    if (type.startsWith("image/") || type.startsWith("video/") || type.startsWith("audio/") || type.startsWith("text/")) return true;
    if (type === "application/pdf" || type === "application/json") return true;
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
      x.setAttribute("aria-label", t("chip.remove", { name: f.name }));
      x.addEventListener("click", () => { state.files.splice(i, 1); renderFiles(); });
      chip.append(x);
      box.append(chip);
    });
  }
  function addFiles(list) {
    Array.from(list || []).forEach((f) => {
      if (state.files.length >= MAX_FILES) return;
      if (f.size > MAX_SIZE) { toast(t("file.tooBig", { name: f.name })); return; }
      if (!allowedFile(f)) { toast(t("file.badType", { name: f.name })); return; }
      state.files.push(f);
    });
    renderFiles();
  }
  $("#plusBtn").addEventListener("click", () => $("#fileInput").click());
  $("#fileInput").addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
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
    const m = el("div", "msg bot");
    const card = el("div", "bot-card");
    card.append(el("p", "bot-note", text));
    m.append(card);
    $("#thread").append(m);
    m.scrollIntoView({ behavior: "smooth", block: "end" });
    return m;
  }

  // ---------- reading the prompt (ar / fr / en) ----------
  function parsePrompt(text) {
    const s = String(text || "");
    const out = {};
    const d = s.match(/(\d{1,2}(?:[.,]\d)?)\s*(ثانية|ثواني|ث\b|secondes?|sec|s\b)/i);
    if (d) {
      const n = Math.round(Number(d[1].replace(",", ".")));
      if (n >= 3 && n <= 90) out.duration = n;
    }
    if (/مربع|1\s*[:：]\s*1|square|carré/i.test(s)) out.aspect = "square";
    else if (/أفقي|افقي|16\s*[:：]\s*9|landscape|horizontal|paysage|يوتيوب|youtube/i.test(s)) out.aspect = "landscape";
    else if (/عمودي|9\s*[:：]\s*16|ريل|ريلز|تيك|تيك\s*توك|ستوري|شورت|reels?|shorts?|vertical|portrait/i.test(s)) out.aspect = "portrait";
    if (/1080|دقة عالية|أوضح|اوضح|full\s*hd|haute\s*définition/i.test(s)) out.resolution = "1080";
    else if (/720|أخف|اخف|أسرع|اسرع|léger|leger|plus\s*rapide|faster|lighter/i.test(s)) out.resolution = "720";
    if (/بلا\s*صوت|بدون\s*صوت|بلا\s*تعليق|بدون\s*تعليق|صامت|sans\s*voix|sans\s*son|muet|no\s*voice|silent/i.test(s)) out.voice = false;
    if (/بلا\s*سابتايتل|بدون\s*سابتايتل|بلا\s*ترجمة|بدون\s*ترجمة|بلا\s*subtitles?|sans\s*sous-?titres?|no\s*subtitles?/i.test(s)) out.subtitles = false;
    if (/بلا\s*موسيقى|بدون\s*موسيقى|بلا\s*موسيق|sans\s*musique|no\s*music/i.test(s)) out.music = false;
    if (/(^|[^a-z0-9])3\s*d([^a-z0-9]|$)|ثلاثي|مجسم|بلندر|blender|three-?d/i.test(s)) out.mode = "3d";
    return out;
  }

  // ---------- thread rendering ----------
  const STEPS = [["plan", 4], ["voice", 18], ["build", 22], ["render", 26], ["edit", 74], ["check", 91], ["deliver", 97]];
  const STEP_3D = [["plan", 4], ["render", 26], ["deliver", 97]];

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
    const lead = el("p", "bot-lead", t(threeD ? "bot.start3d" : "bot.start"));
    const list = el("ul", "steps");
    const defs = threeD ? STEP_3D : STEPS;
    const rows = new Map();
    defs.forEach(([id]) => {
      const li = el("li", "step");
      const dot = el("span", "dot");
      const txt = el("span", null, t(stepKey(threeD, id)));
      li.append(dot, txt);
      list.append(li);
      rows.set(id, { li, txt });
    });
    const result = el("div", "result");
    card.append(lead, list, result);
    m.append(card);
    $("#thread").append(m);
    m.scrollIntoView({ behavior: "smooth", block: "end" });
    const ui = { m, rows, result, lead, list, threeD, leadKey: threeD ? "bot.start3d" : "bot.start" };
    state.bots.push(ui);
    return ui;
  }

  function updateBot(ui, job) {
    const defs = ui.threeD ? STEP_3D : STEPS;
    const steps = Array.isArray(job.steps) ? job.steps : [];
    if (steps.length) {
      const byId = new Map(steps.map((s) => [s.id, s]));
      defs.forEach(([id]) => {
        const row = ui.rows.get(id);
        const s = byId.get(id);
        if (!row) return;
        if (!s) { row.li.style.display = "none"; return; }
        row.li.style.display = "";
        row.li.className = "step" + (s.status === "done" ? " done" : s.status === "active" ? " active" : "");
        row.li.querySelector(".dot").innerHTML = s.status === "done" ? ICON_CHECK : "";
      });
      return;
    }
    // no per-step info: follow overall progress
    const p = Number(job.progress) || 0;
    const doneAll = job.status === "done";
    defs.forEach(([id, base], idx) => {
      const row = ui.rows.get(id);
      if (!row) return;
      const next = defs[idx + 1] ? defs[idx + 1][1] : 101;
      let cls = "step";
      if (doneAll || p >= next) cls += " done";
      else if (p >= base || (job.status === "queued" && idx === 0)) cls += " active";
      row.li.className = cls;
      row.li.querySelector(".dot").innerHTML = cls.includes("done") ? ICON_CHECK : "";
    });
  }

  function renderResult(ui, job, aspect) {
    ui.result.textContent = "";
    ui.result.className = "result";
    if (job.status === "done") {
      ui.list.style.display = "none";
      ui.leadKey = "bot.done";
      ui.lead.textContent = t("bot.done");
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
      if (info.duration) bits.push(t("dur.short", { n: Number(info.duration).toFixed(0) }));
      bits.push(t("result.ready"));
      meta.append(el("span", null, bits.join(" · ")));
      const dl = el("a", "dl-btn", t("result.download"));
      dl.href = video.src;
      dl.download = "harrek.mp4";
      dl.setAttribute("download", "harrek.mp4");
      dl.target = "_blank";
      dl.rel = "noopener";
      meta.append(dl);
      ui.result.append(meta);
      ui.result.append(el("p", "bot-note", t("bot.again")));
    } else if (job.status === "failed") {
      ui.leadKey = "bot.failed";
      ui.lead.textContent = t("bot.failed");
      ui.list.style.display = "none";
      ui.result.append(el("p", "bot-error", t("bot.failedHint")));
    }
    ui.m.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  // ---------- submit ----------
  function localizeServerError(msg) {
    const m = String(msg || "");
    const r = m.match(/(\d+)\s*ثانية/);
    if (m.includes("تجاوز الحد")) return t("err.rate", { s: r ? r[1] : "30" });
    if (/نوع الملف|أكبر من 25|الحد الأقصى|اكتب وصفاً/.test(m)) return m; // server-side validation stays concise
    return m;
  }
  async function onSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    const text = promptBox.value.trim();
    const hasVideo = state.files.some(isVideo);
    if (text.length < 4 && !hasVideo) { promptBox.focus(); return; }

    const parsed = parsePrompt(text);
    const o = { ...state.opts };
    // the prompt drives whatever the visitor did not set by hand
    if (!state.touched.duration && parsed.duration) o.duration = parsed.duration;
    if (!state.touched.aspect && parsed.aspect) o.aspect = parsed.aspect;
    if (!state.touched.resolution && parsed.resolution) o.resolution = parsed.resolution;
    if (!state.touched.voice && parsed.voice === false) o.voice = false;
    if (!state.touched.subtitles && parsed.subtitles === false) o.subtitles = false;
    if (!state.touched.music && parsed.music === false) o.music = false;

    state.opts = { ...o };
    renderOpts();

    const threeD = parsed.mode === "3d";
    const reverse = !threeD && hasVideo;

    const fd = new FormData();
    fd.append("brief", text || (reverse ? t("reverse.prompt") : ""));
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
    const shownText = text || t("reverse.prompt");
    appendUser(shownText, names);
    promptBox.value = "";
    autoGrow();
    const sentFiles = state.files.slice();
    state.files = [];
    renderFiles();

    const ui = makeBotMessage(threeD);
    updateBot(ui, { status: "queued", steps: [] });
    setBusy(true);
    try {
      const res = await fetch("/api/jobs", { method: "POST", body: fd, headers: ownerHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(localizeServerError(data.error) || t("err.generic"));
      const job = data.job || {};
      job.id = data.id;
      updateBot(ui, { ...job, steps: job.steps || [] });
      startPolling(data.id, ui, o.aspect);
    } catch (err) {
      state.files = sentFiles;
      renderFiles();
      promptBox.value = shownText === t("reverse.prompt") ? "" : shownText;
      autoGrow();
      ui.leadKey = null;
      ui.lead.textContent = t("bot.sendFail");
      ui.list.style.display = "none";
      ui.result.append(el("p", "bot-error", String(err.message || err)));
      setBusy(false);
    }
  }
  function setBusy(b) {
    state.busy = b;
    $("#sendBtn").disabled = b;
  }

  function startPolling(id, ui, aspect) {
    if (state.pollTimer) clearInterval(state.pollTimer);
    let fails = 0;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { headers: ownerHeaders() });
        if (!res.ok) { fails++; if (fails >= 8) { clearInterval(state.pollTimer); state.pollTimer = null; setBusy(false); } return; }
        fails = 0;
        const { job } = await res.json();
        if (!job) return;
        updateBot(ui, job);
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
      appendUser(active.brief || t("restore.brief"), []);
      const threeD = active.mode === "3d";
      const ui = makeBotMessage(threeD);
      updateBot(ui, { status: "running", steps: [] });
      setBusy(true);
      startPolling(active.id, ui, active.aspect || "portrait");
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
      $("#skillsList").append(el("li", "skill", t("skills.loadErr")));
    }
  }
  function renderSkills() {
    const ul = $("#skillsList");
    ul.textContent = "";
    let on = 0;
    state.skills.forEach((s) => {
      const li = el("li", "skill" + (s.enabled !== false ? " is-on" : ""));
      const plug = el("span", "skill-plug");
      plug.innerHTML = ICON_PLUG;
      const body = el("div", "skill-body");
      const isImp = s.builtin && s.id === "impeccable";
      const dispName = isImp ? t("skills.imp.name") : s.name;
      const dispDesc = isImp ? t("skills.imp.desc") : (s.description || t("skills.added"));
      body.append(el("span", "skill-name", dispName + (s.builtin ? " " + t("skills.builtin") : "")));
      body.append(el("span", "skill-desc", dispDesc));
      const sw = el("button", "switch");
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", s.enabled !== false ? "true" : "false");
      sw.setAttribute("aria-label", t("skills.toggle") + ": " + dispName);
      sw.addEventListener("click", async () => {
        sw.disabled = true;
        try {
          const res = await fetch(`/api/skills/${encodeURIComponent(s.id)}`, {
            method: "PUT", headers: ownerHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ enabled: !(s.enabled !== false) }),
          });
          const data = await res.json();
          if (data.skills) { state.skills = data.skills; renderSkills(); } else sw.disabled = false;
        } catch { sw.disabled = false; }
      });
      li.append(plug, body, sw);
      if (!s.builtin) {
        const del = el("button", "skill-del", t("skills.delete"));
        del.type = "button";
        del.addEventListener("click", async () => {
          del.disabled = true;
          try {
            const res = await fetch(`/api/skills/${encodeURIComponent(s.id)}`, { method: "DELETE", headers: ownerHeaders() });
            const data = await res.json();
            if (data.skills) { state.skills = data.skills; renderSkills(); } else del.disabled = false;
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
    const st = $("#skillStatus");
    st.classList.remove("bad");
    if (f.size > 60000) { st.textContent = t("skills.fileBig"); st.classList.add("bad"); return; }
    const content = await f.text().catch(() => "");
    $("#skillContent").value = content.slice(0, 20000);
    $("#skillFileName").textContent = f.name;
    if (!$("#skillName").value.trim()) $("#skillName").value = f.name.replace(/\.(md|txt|json)$/i, "").replace(/^skill$/i, "").slice(0, 60);
    st.textContent = t("skills.fileLoaded");
  });
  $("#skillAdd").addEventListener("click", async () => {
    const name = $("#skillName").value.trim();
    const content = $("#skillContent").value.trim();
    const st = $("#skillStatus");
    st.classList.remove("bad");
    if (name.length < 2) { st.textContent = t("skills.needName"); st.classList.add("bad"); return; }
    if (content.length < 20) { st.textContent = t("skills.needContent"); st.classList.add("bad"); return; }
    const btn = $("#skillAdd");
    btn.disabled = true;
    st.textContent = t("skills.linking");
    try {
      const res = await fetch("/api/skills", {
        method: "POST", headers: ownerHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ name, content, description: content.replace(/\s+/g, " ").slice(0, 120) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("skills.addErr"));
      state.skills = data.skills || state.skills.concat(data.skill ? [data.skill] : []);
      renderSkills();
      $("#skillName").value = ""; $("#skillContent").value = ""; $("#skillFileName").textContent = t("skills.none");
      st.textContent = t("skills.ready");
    } catch (err) {
      st.textContent = t("skills.addErr"); st.classList.add("bad");
    } finally { btn.disabled = false; }
  });

  // ---------- showcase gallery ----------
  let galleryItems = null;
  const GAL_LOCAL = {
    "مقهى مختص — إعلان قهوة": { fr: ["Café de spécialité — spot", "Reel vertical 9:16 · 15 s · caramel et crème"], en: ["Specialty coffee — café spot", "Vertical reel 9:16 · 15 s · caramel and cream"] },
    "تطبيق توصيل أكل": { fr: ["App de livraison de repas", "Carré 1:1 · 15 s · rouge chaud et compteur"], en: ["Food delivery app", "Square 1:1 · 15 s · warm red and number counter"] },
    "ورشة تكوين موشن": { fr: ["Atelier de motion design", "Horizontal 16:9 · 15 s · olive et or · parcours en étapes"], en: ["Motion design workshop", "Horizontal 16:9 · 15 s · olive and gold · step grid"] },
    "عطر ليلى — عنبر وورد": { fr: ["Parfum Layla — ambre et rose", "Vertical 9:16 · 30 s · terre et rose · cartes 3D"], en: ["Layla perfume — amber and rose", "Vertical 9:16 · 30 s · clay and rose · 3D cards"] },
    "معرض سيارات مضمونة": { fr: ["Concession auto garantie", "Horizontal 16:9 · 30 s · bronze · contrôle et garantie"], en: ["Certified car dealership", "Horizontal 16:9 · 30 s · bronze · inspection and warranty"] },
    "دار البقلاوة — حلوة العيد": { fr: ["Dar El Baklawa — gâteaux de l'Aïd", "Carré 1:1 · 30 s · ambre gourmand · coffrets et cadeaux"], en: ["Dar El Baklawa — Eid sweets", "Square 1:1 · 30 s · warm amber · gift boxes"] },
  };
  function galText(it) {
    if (lang !== "ar" && it?.title && GAL_LOCAL[it.title]?.[lang]) {
      return { title: GAL_LOCAL[it.title][lang][0], sub: GAL_LOCAL[it.title][lang][1] };
    }
    return { title: it?.title || "نموذج", sub: it?.subtitle || "" };
  }
  function renderGallery() {
    const g = $("#gallery");
    g.textContent = "";
    galleryItems.forEach((it) => {
      const ratio = String(it.ratio || "9:16").replace(":", "-");
      const card = el("button", "gal-card ratio-" + ratio);
      card.type = "button";
      const v = document.createElement("video");
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = "metadata";
      if (it.poster) v.poster = it.poster;
      if (it.src) v.src = it.src;
      const loc = galText(it);
      const info = el("span", "gal-info");
      info.append(el("strong", null, loc.title), el("span", null, loc.sub));
      card.append(v, info);
      card.addEventListener("click", () => {
        const playing = card.classList.contains("playing");
        $$(".gal-card.playing", g).forEach((c) => { c.classList.remove("playing"); c.querySelector("video")?.pause(); });
        if (!playing) { card.classList.add("playing"); v.play().catch(() => {}); }
      });
      g.append(card);
    });
  }
  async function loadGallery() {
    const g = $("#gallery");
    if (galleryItems) { renderGallery(); return; }
    let items = [];
    for (const url of ["/showcase/manifest.json", "/media/showcase/manifest.json"]) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) { const d = await res.json(); if (Array.isArray(d?.items)) { items = d.items; break; } }
      } catch {}
    }
    items = items.slice(0, 8);
    galleryItems = items;
    if (!items.length) { g.hidden = true; $("#galleryEmpty").hidden = false; return; }
    $("#galleryEmpty").hidden = true;
    renderGallery();
  }

  // ---------- boot ----------
  applyLang();
  autoGrow();
  restoreActive();
})();

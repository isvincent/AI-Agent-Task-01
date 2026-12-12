/* ==========================================================
   AI Agent 100｜主程式
   瀏覽、搜尋、篩選、提示詞填空與複製、設定、進度徽章、PWA
   ========================================================== */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CASES = window.CASES, CATS = window.CATS, CAPS = window.CAPS, I18N = window.I18N;
  const root = document.documentElement;

  /* ---------- 本機儲存 ---------- */
  const KEY = "a100:";
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* 隱私模式 */ } };

  const DEFAULTS = { sound: "on", device: "auto", layout: "auto", lang: "zh", font: "normal", theme: "system" };
  let prefs = { ...DEFAULTS, ...load("prefs", {}) };
  let done = new Set(load("done", []));
  let favs = new Set(load("favs", []));
  let vals = load("vals", {});          // 每個案例填寫的欄位值
  let stats = { copies: 0, quiz: 0, pref: 0, ...load("stats", {}) };
  let gotBadges = new Set(load("badges", []));
  let view = load("view", "grid");

  const state = { cat: -1, q: "", status: "all", lv: 0, cap: "all", sort: "id" };
  let current = 0, editing = false, edited = false;

  /* ---------- 語言 ---------- */
  const L = () => I18N[prefs.lang] || I18N.zh;
  const T = (k) => L()[k] ?? I18N.zh[k] ?? k;
  const isEn = () => prefs.lang === "en";
  const fmt = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const catName = (i) => isEn() ? CATS[i].en : CATS[i].zh;
  const freqName = (f) => isEn() ? (I18N.en.freq[f] || f) : f;
  const title = (c) => isEn() ? c.en : c.t;

  /* ---------- 提示詞變數 ---------- */
  const VAR_RE = /\{\{([^|}]+)\|([^}]*)\}\}/g;
  function varsOf(c) {
    const seen = new Map();
    for (const m of c.p.matchAll(VAR_RE)) if (!seen.has(m[1])) seen.set(m[1], m[2]);
    return [...seen].map(([label, def]) => ({ label, def }));
  }
  function valueOf(c, label, def) {
    const v = vals[c.id]?.[label];
    return v != null && v.trim() !== "" ? v : def;
  }
  function filled(c) { return c.p.replace(VAR_RE, (_, l, d) => valueOf(c, l, d)); }
  function highlightText(s) {
    return esc(s)
      .replace(/【[^】]+】/g, (m) => `<span class="sec">${m}</span>`)
      .replace(/^(\d+\.|- |🟢|🟡|🔴|[①-⑩])/gm, (m) => `<span class="bul">${m}</span>`);
  }
  function promptHTML(c) {
    let html = "", last = 0;
    for (const m of c.p.matchAll(VAR_RE)) {
      html += highlightText(c.p.slice(last, m.index));
      html += `<span class="var" data-var="${esc(m[1])}">${esc(valueOf(c, m[1], m[2]))}</span>`;
      last = m.index + m[0].length;
    }
    html += highlightText(c.p.slice(last));
    const lines = html.split("\n");
    lines[0] = `<span class="role">${lines[0]}</span>`;
    return lines.join("\n");
  }

  /* ---------- 吐司訊息 ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2300);
  }

  /* ---------- 彩帶特效 ---------- */
  const fx = $("#fx"), fctx = fx.getContext("2d");
  let parts = [], fxRun = false;
  function confetti(n = 120, x = innerWidth / 2, y = innerHeight / 3) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["#6c4cff", "#ff4f9a", "#ffc93c", "#00b8a9", "#33b5ff", "#ff8a3d"];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 8;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6, r: 4 + Math.random() * 6, c: colors[i % colors.length], rot: Math.random() * 6, vr: (Math.random() - .5) * .3, life: 0, sh: Math.random() < .5 });
    }
    if (!fxRun) { fxRun = true; requestAnimationFrame(fxLoop); }
  }
  function fxLoop() {
    fx.width = innerWidth; fx.height = innerHeight;
    fctx.clearRect(0, 0, fx.width, fx.height);
    parts = parts.filter((p) => p.life < 140 && p.y < fx.height + 20);
    for (const p of parts) {
      p.life++; p.vy += 0.22; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rot); fctx.fillStyle = p.c;
      fctx.globalAlpha = Math.max(0, 1 - p.life / 140);
      if (p.sh) fctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); else { fctx.beginPath(); fctx.arc(0, 0, p.r / 1.4, 0, 7); fctx.fill(); }
      fctx.restore();
    }
    if (parts.length) requestAnimationFrame(fxLoop); else { fxRun = false; fctx.clearRect(0, 0, fx.width, fx.height); }
  }

  /* ==========================================================
     設定：裝置／版面／色系／字體／語言／音效／全螢幕
     ========================================================== */
  const sysDark = matchMedia("(prefers-color-scheme: dark)");
  const FRAME = { phone: { portrait: 400, landscape: 820 }, tablet: { portrait: 820, landscape: 1180 } };

  function applyLayout() {
    const w = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth), h = innerHeight;
    const orient = prefs.layout === "auto" ? (w >= h ? "landscape" : "portrait") : prefs.layout;
    let device = prefs.device;
    if (device === "auto") device = w < 640 ? "phone" : w < 1024 ? "tablet" : "desktop";
    // 手機橫放時寬度可能 > 640，以高度輔助判斷
    if (prefs.device === "auto" && device !== "phone" && h < 500 && w < 1000) device = "phone";
    let frame = null;
    if (prefs.device !== "auto" && FRAME[device]) {
      const fw = FRAME[device][orient];
      if (w > fw + 40) frame = fw;
    }
    root.dataset.device = device;
    root.dataset.orient = orient;
    root.classList.toggle("sim", !!frame);
    root.style.setProperty("--frame-w", frame ? frame + "px" : "100vw");
  }

  function applyTheme() {
    const t = prefs.theme === "system" ? (sysDark.matches ? "dark" : "light") : prefs.theme;
    root.dataset.theme = t;
  }

  function applyLang() {
    root.lang = isEn() ? "en" : "zh-Hant";
    $$("[data-i18n]").forEach((el) => { const v = T(el.dataset.i18n); if (typeof v === "string") el.innerHTML = v; });
    $$("[data-i18n-ph]").forEach((el) => el.placeholder = T(el.dataset.i18nPh));
    $$("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", T(el.dataset.i18nAria)));
    $(".en-note").hidden = !isEn();
    document.title = isEn() ? "AI Agent 100 | Interactive Agent Workflow Guide" : "AI Agent 100｜代理工作互動教學網站";
  }

  function applyAll() {
    root.dataset.font = prefs.font;
    Sound.setEnabled(prefs.sound === "on");
    applyTheme(); applyLayout(); applyLang();
    buildCapSelect(); buildHot(); renderCats(); renderChips(); renderCards(); renderHow(); renderFlips(); renderQuiz(true); renderProgress(); renderPrefs(); typer();
    if ($("#detail").open) openCase(current, true);
  }

  function setPref(key, val) {
    if (key === "full") return toggleFullscreen(val === "on");
    prefs[key] = val; store("prefs", prefs);
    if (key === "sound" && val === "on") { Sound.setEnabled(true); Sound.play("toggle"); } else Sound.play("toggle");
    stats.pref++; store("stats", stats);
    applyAll(); checkBadges();
  }

  async function toggleFullscreen(on) {
    try {
      const el = document.documentElement;
      if (on && !document.fullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        else throw new Error("unsupported");
      } else if (!on && document.fullscreenElement) await document.exitFullscreen();
      Sound.play("toggle");
      stats.pref++; store("stats", stats); checkBadges();
    } catch { toast(T("fsFail")); Sound.play("wrong"); }
    renderPrefs();
  }

  function renderPrefs() {
    const box = $("#prefRows"), P = T("prefs");
    box.innerHTML = "";
    Object.entries(P).forEach(([key, [ic, name, sub, opts]]) => {
      const cur = key === "full" ? (document.fullscreenElement ? "on" : "off") : prefs[key];
      const row = document.createElement("div");
      row.className = "pref";
      row.innerHTML = `<div class="pref-l"><span class="pi">${ic}</span><span>${name}<small>${sub}</small></span></div>
        <div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) =>
          `<button role="radio" aria-pressed="${v === cur}" aria-checked="${v === cur}" data-k="${key}" data-v="${v}">${l}</button>`).join("")}</div>`;
      box.append(row);
    });
  }
  $("#prefRows").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]"); if (!b) return;
    setPref(b.dataset.k, b.dataset.v);
  });

  /* ==========================================================
     主視覺：打字機、數字跳動
     ========================================================== */
  let typeIdx = 0, typeTimer;
  function typer() {
    clearTimeout(typeTimer);
    const el = $("#typer"); const words = T("typer");
    const word = words[typeIdx % words.length];
    let del = false, txt = el.textContent;
    const step = () => {
      if (!del) {
        if (txt.length > 0 && !word.startsWith(txt)) { txt = txt.slice(0, -1); }
        else if (txt.length < word.length) { txt = word.slice(0, txt.length + 1); }
        else { del = true; typeTimer = setTimeout(step, 1800); return; }
      } else {
        if (txt.length) txt = txt.slice(0, -1);
        else { typeIdx++; typer(); return; }
      }
      el.textContent = txt;
      typeTimer = setTimeout(step, del ? 45 : 110);
    };
    step();
  }

  function countUp() {
    $$("[data-count]").forEach((el) => {
      const to = +el.dataset.count; const t0 = performance.now();
      const f = (t) => { const k = Math.min(1, (t - t0) / 1200); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    });
  }

  /* ==========================================================
     代理原理：圓環互動
     ========================================================== */
  let howStep = 0, howAuto = true, howTimer;
  function renderHow() {
    const [h, p, ex] = T("how")[howStep];
    const card = $("#howCard");
    card.innerHTML = `<h3>${h}</h3><p>${p}</p><div class="ex">${ex}</div>`;
    card.classList.remove("pop"); void card.offsetWidth; card.classList.add("pop");
    $$(".node").forEach((n) => n.classList.toggle("on", +n.dataset.step === howStep));
    $(".ring-dash").style.transform = `rotate(${-90 + howStep * 90 - 29}deg)`;
  }
  function howCycle() {
    clearInterval(howTimer);
    howTimer = setInterval(() => { if (!howAuto) return clearInterval(howTimer); howStep = (howStep + 1) % 4; renderHow(); }, 3400);
  }
  $$(".node").forEach((n) => n.addEventListener("click", () => { howAuto = false; howStep = +n.dataset.step; renderHow(); Sound.play("right"); }));

  /* ==========================================================
     領域卡與篩選籤
     ========================================================== */
  function renderCats() {
    const g = $("#catGrid"); g.innerHTML = "";
    CATS.forEach((c, i) => {
      const n = CASES.filter((x) => x.cat === i && done.has(x.id)).length;
      const b = document.createElement("button");
      b.className = "cat-card reveal in" + (state.cat === i ? " on" : "");
      b.style.setProperty("--c", c.c); b.style.setProperty("--c2", c.c2);
      b.innerHTML = `<span class="ce">${c.ic}</span><h3>${catName(i)}</h3><small>${T("cases10")} · ${T("explored")} ${n}/10</small><div class="cmini"><i style="width:${n * 10}%"></i></div><span class="deco"></span>`;
      b.addEventListener("click", () => { state.cat = i; Sound.play("whoosh"); refresh(); $("#cases").scrollIntoView({ behavior: "smooth" }); });
      g.append(b);
    });
  }
  function renderChips() {
    const box = $("#catChips"); box.innerHTML = "";
    const mk = (i, label) => {
      const b = document.createElement("button");
      b.className = "chip"; b.setAttribute("aria-pressed", state.cat === i);
      if (i >= 0) b.style.setProperty("--c", CATS[i].c);
      b.innerHTML = label;
      b.addEventListener("click", () => { state.cat = i; Sound.play("tap"); refresh(); });
      box.append(b);
    };
    mk(-1, "✨ " + T("allCats"));
    CATS.forEach((c, i) => mk(i, `${c.ic} ${catName(i)}`));
  }
  function buildCapSelect() {
    const s = $("#fCap");
    s.innerHTML = `<option value="all">${T("capAll")}</option>` + Object.entries(CAPS).map(([k, [ic, zh, en]]) => `<option value="${k}">${ic} ${isEn() ? en : zh}</option>`).join("");
    s.value = state.cap;
  }
  function buildHot() {
    const box = $("#hot");
    box.innerHTML = `<span>${T("hotLabel")}</span>` + T("hot").map((w) => `<button data-hot="${esc(w)}">${esc(w)}</button>`).join("");
  }
  $("#hot").addEventListener("click", (e) => {
    const b = e.target.closest("[data-hot]"); if (!b) return;
    $("#q").value = b.dataset.hot; state.q = b.dataset.hot; Sound.play("tap"); refresh();
  });

  /* ==========================================================
     案例搜尋與卡片
     ========================================================== */
  function haystack(c) {
    const caps = c.k.split(" ").map((k) => CAPS[k].slice(1).join(" ")).join(" ");
    return [pad(c.id), c.id, c.t, c.en, c.d, c.o, c.s, c.ed, c.f, freqName(c.f), CATS[c.cat].zh, CATS[c.cat].en, caps, c.p.replace(VAR_RE, "$1 $2")].join(" ").toLowerCase();
  }
  const HAY = new Map(CASES.map((c) => [c.id, haystack(c)]));
  const terms = () => state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);

  function filtered() {
    const qs = terms();
    let list = CASES.filter((c) =>
      (state.cat < 0 || c.cat === state.cat) &&
      (state.lv == 0 || c.lv == state.lv) &&
      (state.cap === "all" || c.k.split(" ").includes(state.cap)) &&
      (state.status === "all" || (state.status === "fav" && favs.has(c.id)) || (state.status === "done" && done.has(c.id)) || (state.status === "new" && !done.has(c.id))) &&
      qs.every((t) => HAY.get(c.id).includes(t)));
    if (state.sort === "lv") list = [...list].sort((a, b) => a.lv - b.lv || a.id - b.id);
    if (state.sort === "name") list = [...list].sort((a, b) => title(a).localeCompare(title(b), isEn() ? "en" : "zh-Hant"));
    return list;
  }
  function mark(text) {
    let h = esc(text);
    const qs = terms(); if (!qs.length) return h;
    const re = new RegExp("(" + qs.map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
    return h.replace(re, "<mark>$1</mark>");
  }
  function snippet(c) {
    const qs = terms(); if (!qs.length) return "";
    const shown = (title(c) + " " + (isEn() ? c.ed : c.d)).toLowerCase();
    if (qs.every((t) => shown.includes(t))) return "";
    const src = [c.s, c.p.replace(VAR_RE, "$2"), c.o];
    for (const s of src) {
      const i = s.toLowerCase().indexOf(qs.find((t) => !shown.includes(t)));
      if (i >= 0) { const a = Math.max(0, i - 14); return (a ? "…" : "") + s.slice(a, i + 30).replace(/\n/g, " ") + "…"; }
    }
    return "";
  }
  const lvStars = (lv) => "★".repeat(lv) + "☆".repeat(3 - lv);

  function renderCards() {
    const list = filtered(), box = $("#cards");
    box.className = "cards" + (view === "list" ? " list" : "");
    $("#count").innerHTML = fmt(T("countTxt"), { n: list.length });
    $("#empty").hidden = list.length > 0;
    const frag = document.createDocumentFragment();
    list.forEach((c, i) => {
      const cat = CATS[c.cat], sn = snippet(c);
      const a = document.createElement("article");
      a.className = "card"; a.style.setProperty("--c", cat.c); a.style.setProperty("--c2", cat.c2); a.style.setProperty("--i", Math.min(i, 24));
      a.innerHTML = `
        <div class="card-band"><span class="card-emoji">${c.ic}</span><span class="card-no"><small>No.</small>${pad(c.id)}</span></div>
        <div class="card-body">
          <span class="card-cat">${cat.ic} ${esc(catName(c.cat))}</span>
          <h3>${mark(title(c))}</h3>
          <p>${mark(isEn() ? c.ed : c.d)}</p>
          ${sn ? `<p class="snip">${T("matchIn")}${mark(sn)}</p>` : ""}
          <div class="meta">
            <span class="tag">⏰ ${esc(freqName(c.f))}</span>
            <span class="tag lv" title="${T("lvName")[c.lv]}">${lvStars(c.lv)}</span>
            ${done.has(c.id) ? `<span class="tag done">✓ ${T("explored")}</span>` : ""}
            <span class="cap-row" aria-hidden="true">${c.k.split(" ").map((k) => `<span title="${CAPS[k][isEn() ? 2 : 1]}">${CAPS[k][0]}</span>`).join("")}</span>
          </div>
        </div>
        <div class="card-foot">
          <button class="open" data-open="${c.id}">${T("open")}</button>
          <div class="row">
            <button class="mini star" data-fav="${c.id}" aria-pressed="${favs.has(c.id)}" aria-label="${T("fav")}" title="${T("fav")}">${favs.has(c.id) ? "⭐" : "☆"}</button>
            <button class="mini" data-qcopy="${c.id}" aria-label="${T("quickCopy")}" title="${T("quickCopy")}">📋</button>
          </div>
        </div>`;
      frag.append(a);
    });
    box.replaceChildren(frag);
  }
  // 讓清單模式與卡片模式都正常排版：卡片模式時 .row 只是一般容器
  $("#cards").addEventListener("click", (e) => {
    const o = e.target.closest("[data-open]"), f = e.target.closest("[data-fav]"), q = e.target.closest("[data-qcopy]");
    if (o) return openCase(+o.dataset.open);
    if (f) return toggleFav(+f.dataset.fav);
    if (q) { const c = CASES[q.dataset.qcopy - 1]; return copyText(filled(c), q); }
    const card = e.target.closest(".card");
    if (card && !e.target.closest("button")) openCase(+card.querySelector("[data-open]").dataset.open);
  });

  function refresh() { renderChips(); renderCats(); renderCards(); }

  let qTimer;
  $("#q").addEventListener("input", (e) => {
    $("#clearQ").hidden = !e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value; renderCards(); if (e.target.value) Sound.play("type"); }, 160);
  });
  $("#clearQ").addEventListener("click", () => { $("#q").value = ""; state.q = ""; $("#clearQ").hidden = true; Sound.play("tap"); renderCards(); $("#q").focus(); });
  $("#fStatus").addEventListener("change", (e) => { state.status = e.target.value; Sound.play("tap"); renderCards(); });
  $("#fLevel").addEventListener("change", (e) => { state.lv = +e.target.value; Sound.play("tap"); renderCards(); });
  $("#fCap").addEventListener("change", (e) => { state.cap = e.target.value; Sound.play("tap"); renderCards(); });
  $("#fSort").addEventListener("change", (e) => { state.sort = e.target.value; Sound.play("tap"); renderCards(); });
  const setView = (v) => { view = v; store("view", v); $("#vGrid").setAttribute("aria-pressed", v === "grid"); $("#vList").setAttribute("aria-pressed", v === "list"); Sound.play("toggle"); renderCards(); };
  $("#vGrid").addEventListener("click", () => setView("grid"));
  $("#vList").addEventListener("click", () => setView("list"));
  function resetFilters() {
    Object.assign(state, { cat: -1, q: "", status: "all", lv: 0, cap: "all", sort: "id" });
    $("#q").value = ""; $("#clearQ").hidden = true;
    $("#fStatus").value = "all"; $("#fLevel").value = "0"; $("#fCap").value = "all"; $("#fSort").value = "id";
    Sound.play("whoosh"); refresh();
  }
  $("#btnReset").addEventListener("click", resetFilters);
  $("#btnEmptyReset").addEventListener("click", resetFilters);

  function lucky() {
    const list = filtered().length ? filtered() : CASES;
    Sound.play("dice");
    const c = list[Math.floor(Math.random() * list.length)];
    setTimeout(() => { openCase(c.id); confetti(50); }, 380);
  }
  $("#btnLucky").addEventListener("click", lucky);
  $("#bnLucky").addEventListener("click", lucky);

  /* ==========================================================
     收藏、複製、已探索
     ========================================================== */
  function toggleFav(id) {
    if (favs.has(id)) { favs.delete(id); Sound.play("unstar"); toast(T("favOff")); }
    else { favs.add(id); Sound.play("star"); toast(T("favOn")); }
    store("favs", [...favs]);
    renderCards(); if ($("#detail").open && current === id) syncDetailButtons();
    checkBadges();
  }
  async function copyText(text, btn) {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; }
    } catch { /* 改用備援 */ }
    if (!ok) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0";
      (document.querySelector("dialog[open]") || document.body).append(ta);
      ta.select(); try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
    }
    if (ok) {
      Sound.play("copy"); toast(T("copied"));
      stats.copies++; store("stats", stats);
      if (btn) { btn.classList.add("ok"); setTimeout(() => btn.classList.remove("ok"), 1200); const r = btn.getBoundingClientRect(); confetti(28, r.left + r.width / 2, r.top); }
      checkBadges();
    } else { Sound.play("wrong"); toast(T("copyFail")); }
  }
  function setDone(id, on) {
    if (on) done.add(id); else done.delete(id);
    store("done", [...done]);
    renderProgress(); checkBadges();
  }

  /* ==========================================================
     案例詳細對話框
     ========================================================== */
  const dlg = $("#detail");
  function openCase(id, silent = false) {
    const c = CASES[id - 1]; if (!c) return;
    const cat = CATS[c.cat];
    const firstOpen = !dlg.open;
    current = id; editing = false; edited = false;
    dlg.style.setProperty("--c", cat.c); dlg.style.setProperty("--c2", cat.c2);
    $("#dCat").textContent = `${cat.ic} ${catName(c.cat)}`;
    $("#dEmoji").textContent = c.ic;
    $("#dNo").textContent = `No.${pad(c.id)} / 100`;
    $("#dTitle").textContent = title(c);
    $("#dEn").textContent = isEn() ? c.t : c.en;
    $("#dTags").innerHTML = `<span class="tag">⏰ ${esc(freqName(c.f))}</span><span class="tag">${T("lvName")[c.lv]}</span><span class="tag">${lvStars(c.lv)}</span>`;
    $("#dScene").textContent = c.s;
    $("#dDesc").textContent = isEn() ? c.ed : c.d + "。";
    $("#dOut").textContent = c.o + (isEn() ? "" : "。");
    const capList = c.k.split(" ");
    $("#dFlow").innerHTML = [
      ["⏰", T("flowTrig"), freqName(c.f)], ["📥", T("flowIn"), ""], [capList.map((k) => CAPS[k][0]).join(""), T("flowTool"), ""], ["📦", T("flowOut"), ""], ["👤", T("flowYou"), ""]
    ].map(([ic, l, s], i) => `<div class="fs" style="animation-delay:${i * 80}ms"><b>${ic}</b>${l}${s ? `<br><small>${esc(s)}</small>` : ""}</div>`).join('<span class="fa">›</span>');
    $("#dCaps").innerHTML = capList.map((k) => `<span class="tag">${CAPS[k][0]} ${CAPS[k][isEn() ? 2 : 1]}</span>`).join("");
    const vs = varsOf(c);
    $("#dVars").innerHTML = vs.map((v, i) => `<label>${esc(v.label)}<input data-label="${esc(v.label)}" value="${esc(valueOf(c, v.label, v.def))}" placeholder="${esc(v.def)}" id="var${i}"></label>`).join("");
    setPromptMode(false);
    renderPrompt();
    syncDetailButtons();
    $("#dPrev").disabled = id === 1; $("#dNext").disabled = id === 100;
    $("#dPos").textContent = fmt(T("pos"), { n: id });
    if (firstOpen) { dlg.showModal(); if (!silent) Sound.play("open"); }
    dlg.scrollTop = 0;
    if (!done.has(id)) setDone(id, true);
    syncDetailButtons();
    history.replaceState(null, "", "#case-" + id);
    if (!silent) renderCards();
  }
  function renderPrompt() {
    const c = CASES[current - 1];
    $("#pOut").innerHTML = edited ? highlightText($("#pText").value) : promptHTML(c);
    if (!edited) $("#pText").value = filled(c);
  }
  function setPromptMode(edit) {
    editing = edit;
    $("#pOut").hidden = edit; $("#pText").hidden = !edit;
    $("#pView").setAttribute("aria-pressed", !edit); $("#pEdit").setAttribute("aria-pressed", edit);
    if (edit) { $("#pText").focus(); } else renderPrompt();
  }
  function syncDetailButtons() {
    const f = favs.has(current);
    $("#dFav").textContent = f ? "⭐" : "☆";
    $("#dFav").setAttribute("aria-pressed", f);
    $("#dDone").textContent = done.has(current) ? T("markOn") : T("markOff");
  }
  $("#dVars").addEventListener("input", (e) => {
    const inp = e.target.closest("input[data-label]"); if (!inp) return;
    (vals[current] ||= {})[inp.dataset.label] = inp.value;
    store("vals", vals);
    edited = false;
    renderPrompt();
    const span = $(`#pOut .var[data-var="${CSS.escape(inp.dataset.label)}"]`);
    if (span) span.animate([{ background: "rgba(255,210,63,.8)" }, { background: "rgba(255,79,154,.28)" }], { duration: 600 });
  });
  $("#pText").addEventListener("input", () => { edited = true; });
  $("#pView").addEventListener("click", () => { setPromptMode(false); Sound.play("toggle"); });
  $("#pEdit").addEventListener("click", () => { setPromptMode(true); Sound.play("toggle"); });
  $("#dCopy").addEventListener("click", (e) => copyText(edited || editing ? $("#pText").value : filled(CASES[current - 1]), e.currentTarget));
  $("#dRestore").addEventListener("click", () => {
    delete vals[current]; store("vals", vals); edited = false;
    openCase(current, true); Sound.play("whoosh"); toast(T("restored"));
  });
  $("#dDownload").addEventListener("click", () => {
    const c = CASES[current - 1];
    const text = edited || editing ? $("#pText").value : filled(c);
    const blob = new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `AI-Agent-${pad(c.id)}-${c.t}.txt`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    Sound.play("success"); toast(T("downloaded"));
  });
  $("#dDone").addEventListener("click", () => { const on = !done.has(current); setDone(current, on); syncDetailButtons(); Sound.play(on ? "right" : "unstar"); renderCards(); });
  $("#dFav").addEventListener("click", () => toggleFav(current));
  $("#dShare").addEventListener("click", async () => {
    const c = CASES[current - 1];
    const url = location.href.split("#")[0] + "#case-" + c.id;
    if (navigator.share) { try { await navigator.share({ title: `AI Agent 100｜${c.t}`, text: c.s, url }); return; } catch { /* 使用者取消 */ return; } }
    copyText(url); toast(T("shared"));
  });
  const go = (d) => { const n = current + d; if (n >= 1 && n <= 100) { Sound.play("whoosh"); openCase(n, true); } };
  $("#dPrev").addEventListener("click", () => go(-1));
  $("#dNext").addEventListener("click", () => go(1));

  // 關閉對話框
  $$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  $$("dialog").forEach((d) => {
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.addEventListener("close", () => {
      Sound.play("close");
      if (d.id === "detail") { history.replaceState(null, "", location.pathname + location.search); renderCards(); }
    });
  });
  // 左右滑動切換案例
  let tx = 0, ty = 0;
  dlg.addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  dlg.addEventListener("touchend", (e) => {
    if (e.target.closest("input, textarea, .seg, .flow")) return;
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.8) go(dx < 0 ? 1 : -1);
  });

  /* ==========================================================
     提示詞五要素：翻轉卡與小測驗
     ========================================================== */
  const EL_COLORS = [["#7b61ff", "#c3b5ff"], ["#ff8a00", "#ffd166"], ["#10b6a8", "#7ef0d6"], ["#2f80ff", "#8fd3ff"], ["#e9479f", "#ffa6d5"]];
  function renderFlips() {
    const g = $("#flipGrid"); g.innerHTML = "";
    T("els").forEach(([key, ic, name, alt, desc, ex], i) => {
      const b = document.createElement("button");
      b.className = "flip reveal in"; b.style.setProperty("--c", EL_COLORS[i][0]); b.style.setProperty("--c2", EL_COLORS[i][1]);
      b.setAttribute("aria-label", name);
      b.innerHTML = `<div class="flip-in"><div class="flip-f"><span class="fe">${ic}</span><h3>${name}</h3><small>${alt}</small><span class="tap">${T("flipTap")}</span></div>
        <div class="flip-b"><h3>${ic} ${name}</h3><p>${desc}</p><code>${esc(ex)}</code></div></div>`;
      b.addEventListener("click", () => { b.classList.toggle("on"); Sound.play("flip"); });
      g.append(b);
    });
  }
  const SEC_MAP = { "情境": "ctx", "任務": "task", "每日任務": "task", "輸出格式": "fmt", "輸出": "fmt", "交付": "fmt", "每日案例格式": "fmt", "限制": "lim" };
  const QUIZ_POOL = [];
  CASES.forEach((c) => {
    const text = c.p.replace(VAR_RE, "$2");
    const lines = text.split("\n");
    QUIZ_POOL.push({ el: "role", s: lines[0] });
    const re = /【([^】]+)】([\s\S]*?)(?=\n【|$)/g;
    for (const m of text.matchAll(re)) { const el = SEC_MAP[m[1]]; if (el) QUIZ_POOL.push({ el, s: m[2].trim() }); }
  });
  let quizItem = null, quizAnswered = false, quizTotal = 0, quizRight = 0;
  function renderQuiz(keep) {
    if (!keep || !quizItem) {
      quizItem = QUIZ_POOL[Math.floor(Math.random() * QUIZ_POOL.length)];
      quizAnswered = false; $("#quizFb").textContent = "";
    }
    let s = quizItem.s; if (s.length > 170) s = s.slice(0, 170) + "…";
    $("#quizSnippet").textContent = s;
    $("#quizOpts").innerHTML = T("els").map(([key, ic, name]) => `<button data-el="${key}">${ic} ${name}</button>`).join("");
    $("#quizScore").textContent = `${quizRight} / ${quizTotal}`;
  }
  $("#quizOpts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-el]"); if (!b || quizAnswered) return;
    quizAnswered = true; quizTotal++;
    const right = b.dataset.el === quizItem.el;
    const ans = T("els").find((x) => x[0] === quizItem.el);
    $$("#quizOpts button").forEach((x) => { if (x.dataset.el === quizItem.el) x.classList.add("right"); });
    if (right) {
      quizRight++; stats.quiz++; store("stats", stats);
      Sound.play("right"); const r = b.getBoundingClientRect(); confetti(36, r.left + r.width / 2, r.top);
      $("#quizFb").textContent = fmt(T("quizRight"), { x: ans[2] });
    } else { b.classList.add("wrong"); Sound.play("wrong"); $("#quizFb").textContent = fmt(T("quizWrong"), { x: ans[2] }); }
    $("#quizScore").textContent = `${quizRight} / ${quizTotal}`;
    checkBadges();
  });
  $("#quizNext").addEventListener("click", () => { Sound.play("whoosh"); renderQuiz(false); });

  /* ==========================================================
     進度與徽章
     ========================================================== */
  function renderProgress() {
    const n = done.size;
    $("#statDone").textContent = n;
    $("#prNum").textContent = n;
    $("#prFg").style.strokeDashoffset = 414.69 * (1 - n / 100);
    const idx = n === 0 ? 0 : n < 20 ? 1 : n < 50 ? 2 : n < 80 ? 3 : n < 100 ? 4 : 5;
    $("#prLabel").textContent = T("prLabels")[idx];
    $("#catBars").innerHTML = CATS.map((c, i) => {
      const k = CASES.filter((x) => x.cat === i && done.has(x.id)).length;
      return `<div class="bar-row" style="--c:${c.c};--c2:${c.c2}"><span>${c.ic}</span><span>${esc(catName(i))}</span><div class="bt"><i style="width:${k * 10}%"></i></div><span>${k}/10</span></div>`;
    }).join("");
    renderBadges();
  }
  function badgeEarned(key) {
    const n = done.size;
    return {
      first: n >= 1, b10: n >= 10, b30: n >= 30, b60: n >= 60, b100: n >= 100,
      cat: CATS.some((_, i) => CASES.filter((x) => x.cat === i).every((x) => done.has(x.id))),
      copy: stats.copies >= 10, fav: favs.size >= 5, quiz: stats.quiz >= 5, pref: stats.pref >= 1
    }[key];
  }
  function renderBadges() {
    $("#badges").innerHTML = T("badgeList").map(([k, ic, name, how]) =>
      `<div class="badge ${badgeEarned(k) ? "got" : ""}"><span class="bi">${ic}</span><b>${name}</b><small>${how}</small></div>`).join("");
  }
  function checkBadges() {
    let newly = null;
    T("badgeList").forEach(([k, ic, name]) => { if (badgeEarned(k) && !gotBadges.has(k)) { gotBadges.add(k); newly = ic + " " + name; } });
    if (newly) {
      store("badges", [...gotBadges]);
      setTimeout(() => { Sound.play("success"); confetti(160); toast(fmt(T("badgeGot"), { x: newly })); }, 350);
    }
    renderBadges();
  }

  /* ==========================================================
     版面互動：設定對話框、導覽、捲動
     ========================================================== */
  const openPrefs = (e) => { e?.preventDefault(); renderPrefs(); $("#prefs").showModal(); Sound.play("open"); };
  $("#btnSettings").addEventListener("click", openPrefs);
  $("#footSettings").addEventListener("click", openPrefs);
  $("#btnDefaults").addEventListener("click", async () => {
    prefs = { ...DEFAULTS }; store("prefs", prefs);
    if (document.fullscreenElement) try { await document.exitFullscreen(); } catch { /* 忽略 */ }
    applyAll(); Sound.play("whoosh"); toast(T("saved"));
  });
  $("#btnClearProgress").addEventListener("click", () => {
    if (!confirm(T("clearAsk"))) return;
    done.clear(); favs.clear(); gotBadges.clear(); vals = {}; stats = { copies: 0, quiz: 0, pref: 0 };
    ["done", "favs", "badges", "vals", "stats"].forEach((k) => localStorage.removeItem(KEY + k));
    refresh(); renderProgress(); Sound.play("whoosh"); toast(T("cleared"));
  });
  $("#btnSearch").addEventListener("click", () => { $("#cases").scrollIntoView({ behavior: "smooth" }); setTimeout(() => $("#q").focus({ preventScroll: true }), 450); Sound.play("tap"); });

  document.addEventListener("fullscreenchange", renderPrefs);
  sysDark.addEventListener?.("change", () => { if (prefs.theme === "system") applyTheme(); });
  let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(applyLayout, 120); });

  // 鍵盤快速鍵
  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
    if (e.key === "/" && !typing && !document.querySelector("dialog[open]")) { e.preventDefault(); $("#cases").scrollIntoView({ behavior: "smooth" }); $("#q").focus({ preventScroll: true }); }
    if (dlg.open && !typing) { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }
  });

  // 一般按鈕點擊音效（若該按鈕沒有自己的音效）
  document.addEventListener("click", (e) => {
    Sound.unlock();
    if (e.target.closest("button, a[href^='#'], .bottomnav a") && !Sound.recent(120)) setTimeout(() => { if (!Sound.recent(60)) Sound.play("tap"); }, 0);
  });

  // 捲動顯示動畫
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: 0.12 });
  $$(".reveal").forEach((el) => io.observe(el));

  // 導覽列目前位置
  const navLinks = $$(".topnav a, .bottomnav a");
  const secIO = new IntersectionObserver((es) => es.forEach((x) => {
    if (x.isIntersecting) navLinks.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + x.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  $$("main > section").forEach((s) => secIO.observe(s));

  // 回到頂端
  addEventListener("scroll", () => $("#toTop").classList.toggle("show", scrollY > 700), { passive: true });
  $("#toTop").addEventListener("click", () => { scrollTo({ top: 0, behavior: "smooth" }); Sound.play("whoosh"); });

  /* ---------- PWA ---------- */
  let installEvt = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("#btnInstall").hidden = false; });
  $("#btnInstall").addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt(); await installEvt.userChoice.catch(() => null);
    installEvt = null; $("#btnInstall").hidden = true;
  });
  addEventListener("appinstalled", () => { toast(T("installed")); Sound.play("success"); confetti(); });
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW", err)));
  }

  /* ---------- 啟動 ---------- */
  $("#vGrid").setAttribute("aria-pressed", view === "grid");
  $("#vList").setAttribute("aria-pressed", view === "list");
  applyAll();
  howCycle();
  countUp();
  const m = location.hash.match(/^#case-(\d+)$/);
  if (m) setTimeout(() => openCase(+m[1], true), 300);
  addEventListener("hashchange", () => { const h = location.hash.match(/^#case-(\d+)$/); if (h && +h[1] >= 1 && +h[1] <= 100) openCase(+h[1]); });
})();

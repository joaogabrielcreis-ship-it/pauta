// Pauta — o que ler agora, um leitor com grifo e o "Li", tudo gravado no Notion.
// Mesmo modelo do Safra: este arquivo roda no GitHub Pages e fala com a função `pauta` do Supabase.

const API = location.hostname.endsWith("github.io")
  ? "https://khevvlkznbewbktlmryt.supabase.co/functions/v1/pauta/"
  : "/api/";

/* ================= estado ================= */
const S = {
  items: new Map(), shelves: {}, readAt: null, loading: null,
  view: "hoje",
  budget: 15, mood: "tanto", nonce: 0, swaps: {},
  f: { q: "", prio: false, lg: null, ty: null, sort: "new", show: 60 },
  art: null, item: null, started: false,
};
const PIN_KEY = "pauta-pin", POS_KEY = "pauta-pos-v1", SKIP_KEY = "pauta-skip-v1", QUEUE_KEY = "pauta-queue-v1", KEEP_KEY = "pauta-keep-v1", PREF_KEY = "pauta-pref-v1";
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
// a pilha (milhares de linhas) e os artigos abertos ficam no Cache do navegador, que aguenta mais que o localStorage
const KV = "pauta-data-v1";
const kv = {
  async get(k) { try { const r = await (await caches.open(KV)).match("/kv/" + k); return r ? r.json() : null; } catch { return null; } },
  async set(k, v) { try { await (await caches.open(KV)).put("/kv/" + k, new Response(JSON.stringify(v))); } catch {} },
  async del(k) { try { await (await caches.open(KV)).delete("/kv/" + k); } catch {} },
};

/* ================= utilidades ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtDate = (iso) => { if (!iso) return ""; const [y, m, d] = iso.slice(0, 10).split("-"); return `${+d} ${MESES[+m - 1]}${y !== todayISO().slice(0, 4) ? " " + y : ""}`; };
const days = (iso) => iso ? Math.max(0, (Date.now() - new Date(iso)) / 864e5) : 365;
const WPM = 230;
const mins = (x) => x.w ? Math.max(1, Math.round(x.w / WPM)) : null;
const minTxt = (m) => m == null ? "" : m < 60 ? `${m} min` : m >= 600 ? `${num(Math.round(m / 60))} h` : `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) : ""}`;
const num = (n) => n.toLocaleString("pt-BR");
const isTodo = (x) => x.s === "high" || x.s === "low";
const shelfNames = (x, n = 2) => (x.sh || []).map((id) => S.shelves[id]).filter(Boolean).slice(0, n);
const byLine = (x) => [x.a, x.pf && x.pf !== x.a ? x.pf : null].filter(Boolean).join(" · ");
const SCORES = [["⭐️⭐️⭐️⭐️⭐️", "5"], ["⭐️⭐️ ⭐️ ⭐️ ½", "4½"], ["⭐️⭐️⭐️⭐️", "4"], ["⭐️⭐️⭐️ ½", "3½"], ["⭐️⭐️⭐️", "3"], ["⭐️⭐️", "2"], ["⭐️", "1"]];
const ICON = {
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  pause: '<path d="M9 5v14M15 5v14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', share: '<path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
};
const icon = (k) => `<svg class="i" viewBox="0 0 24 24">${ICON[k]}</svg>`;

function toast(msg, err, action) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ""}`;
  t.classList.toggle("err", !!err); t.classList.toggle("act", !!action); t.classList.add("on");
  if (action) $("button", t).onclick = () => { t.classList.remove("on"); action.fn(); };
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), action ? 7000 : err ? 4200 : 2400);
}
const haptic = (() => {
  let lab;
  return () => {
    try {
      if (navigator.vibrate) return void navigator.vibrate(8);
      if (!lab) {
        lab = document.createElement("label"); lab.setAttribute("aria-hidden", "true");
        lab.style.cssText = "position:fixed;left:-200px;top:0;width:1px;height:1px;overflow:hidden;opacity:0";
        const i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); i.tabIndex = -1;
        lab.appendChild(i); document.body.appendChild(lab);
      }
      lab.click();
    } catch {}
  };
})();

/* ================= API ================= */
async function api(path, body) {
  let res;
  try {
    res = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { "x-pauta-pin": store.get(PIN_KEY) || "", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error(navigator.onLine ? "Não consegui falar com o servidor." : "Sem internet."), { net: true });
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(json.error); throw new Error(json.error || "Senha incorreta."); }
  if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);
  return json;
}
const qs = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

/* ================= sem internet: ações guardadas para enviar depois ================= */
const queue = () => store.get(QUEUE_KEY) || [];
const inQueue = (qid) => queue().some((q) => q.qid === qid);
const dequeue = (qid) => { store.set(QUEUE_KEY, queue().filter((q) => q.qid !== qid)); syncLabel(); };
function enqueue(path, body) {
  const qid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  store.set(QUEUE_KEY, [...queue(), { qid, path, body, t: S.items.get(body.id)?.t || S.item?.t || "" }]);
  syncLabel();
  return { queued: true, qid };
}
// grava agora ou, sem conexão, guarda. Se já há algo do mesmo artigo na fila, entra atrás para manter a ordem
async function write(path, body) {
  if (queue().some((q) => q.body.id === body.id)) { const r = enqueue(path, body); flush(); return r; }
  try { return await api(path, body); }
  catch (e) { if (e.net) return enqueue(path, body); throw e; }
}
const sent = {};   // respostas do que saiu da fila, para o Desfazer
function flush() {
  if (flush.p) return flush.p;
  if (!queue().length) return Promise.resolve();
  flush.p = (async () => {
    const heads = {}, stuck = new Set();
    for (const q of queue()) {
      const id = q.body.id;
      if (stuck.has(id) || !inQueue(q.qid)) continue;   // desfeito nesse meio-tempo, ou esperando o anterior
      const body = q.path === "highlight" && heads[id] ? { ...q.body, hasGrifos: true } : q.body;
      try {
        const r = await api(q.path, body);
        if (r.head) heads[id] = r.head;
        sent[q.qid] = r;
        const h = S.art && S.item?.id === id && S.art.highlights?.find((x) => x.qid === q.qid);
        if (h) {
          h.ids = r.ids; delete h.qid;
          if (r.head) { S.art.hasGrifos = true; S.art.grifosHead = r.head; h.head = r.head; }
          kv.set(artKey(id), S.art); redrawMarks();
        }
        dequeue(q.qid);
      } catch (e) {
        if (e.net || !store.get(PIN_KEY)) break;
        stuck.add(id);
        store.set(QUEUE_KEY, queue().map((x) => x.qid === q.qid ? { ...x, err: e.message } : x));
      }
    }
  })().finally(() => { flush.p = null; syncLabel(); });
  return flush.p;
}
// o que ainda não foi enviado vale mais que o que veio do Notion
function applyQueue() {
  for (const { path, body } of queue()) {
    const x = S.items.get(body.id); if (!x) continue;
    if (path === "done" || path === "dismiss") S.items.delete(body.id);
    else if (path === "status") x.s = body.s;
  }
}
function withPending(a, id) {
  const have = new Set((a.highlights || []).map((h) => h.qid));
  for (const q of queue()) if (q.path === "highlight" && q.body.id === id && !have.has(q.qid))
    a.highlights = [...(a.highlights || []), { text: q.body.text, note: q.body.note || null, ids: null, qid: q.qid }];
  return a;
}
const QNAME = { highlight: "Grifo", done: "Terminei", status: "Prioridade", dismiss: "Dispensar" };
function openQueue() {
  const l = queue();
  openSheet(`<div class="eyebrow">Por enviar ao Notion</div><h2>${l.length} ${l.length === 1 ? "ação guardada" : "ações guardadas"}</h2>
    <div class="list" style="margin-top:14px">${l.map((q) => `<button class="row tap" type="button" data-q="${q.qid}">
      <span><span class="nm">${esc(QNAME[q.path] || q.path)}: ${esc(q.t)}</span><span class="meta">${esc(q.err || "Esperando conexão")}</span></span><span class="min">Descartar</span></button>`).join("")}</div>
    <button class="btn primary big" type="button" id="qNow" style="margin-top:14px">Enviar agora</button>`, (root) => {
    $$("[data-q]", root).forEach((b) => b.onclick = () => {
      if (!confirm("Descartar esta ação sem enviar ao Notion?")) return;
      dequeue(b.dataset.q); S.readAt = null; closeSheet(); sync();
    });
    $("#qNow", root).onclick = () => { closeSheet(); sync(); };
  });
}
window.addEventListener("online", () => { if (store.get(PIN_KEY)) sync(true); });

/* ================= dados ================= */
async function saveItems() { await kv.set("items", { items: [...S.items.values()], readAt: S.readAt }); }

// primeira vez: puxa a pilha inteira em partes; depois, só o que mudou desde a última leitura
async function sync(quiet) {
  if (S.loading) return S.loading;
  setSync("busy");
  S.loading = (async () => {
    try {
      await flush();
      const full = !S.readAt;
      const since = full ? null : new Date(new Date(S.readAt) - 120000).toISOString();
      let cursor = null, readAt = null, got = 0;
      const fresh = full ? new Map() : null;
      do {
        const r = await api("items?" + qs({ cursor, since }));
        readAt = readAt || r.readAt;
        for (const x of r.items) {
          if (full) fresh.set(x.id, x);
          else if (x.s === "done") S.items.delete(x.id);
          else S.items.set(x.id, x);
        }
        got += r.items.length; cursor = r.next;
        if (full) { S.firstLoad = got; if (S.view === "hoje" && !S.items.size) renderHoje(); }
      } while (cursor);
      if (full) S.items = fresh;
      S.readAt = readAt; S.firstLoad = null; applyQueue();
      await saveItems();
      setSync("ok"); render();
      loadShelves();
    } catch (e) {
      setSync("err");
      if (!quiet) toast(e.message, true);
    } finally { S.loading = null; }
  })();
  return S.loading;
}
async function loadShelves(force) {
  const c = await kv.get("shelves");
  if (c && !force && Date.now() - c.at < 7 * 864e5) { S.shelves = c.map; return; }
  try { S.shelves = await api("shelves"); await kv.set("shelves", { map: S.shelves, at: Date.now() }); render(); } catch {}
}
function setSync(state) {
  const b = $("#syncBtn"); b.classList.toggle("busy", state === "busy"); b.classList.toggle("err", state === "err");
  b.dataset.state = state; syncLabel();
}
function syncText() {
  const st = $("#syncBtn").dataset.state;
  if (st === "busy") return "atualizando…";
  if (st === "err") return "sem conexão";
  if (!S.readAt) return "";
  const min = Math.round((Date.now() - new Date(S.readAt)) / 60000);
  return "Notion " + (min < 1 ? "agora" : min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.round(min / 60)} h` : fmtDate(S.readAt));
}
function syncLabel() {
  const todo = [...S.items.values()].filter((x) => x.s !== "done").length;
  $("#viewSub").textContent = [todo ? `${num(todo)} na pilha` : "", queue().length ? `${queue().length} por enviar` : "", syncText()].filter(Boolean).join(" · ");
}

/* ================= login ================= */
function keyFromLink() {
  const m = location.hash.match(/[#&]k=([^&]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}
function logout(msg) {
  store.del(PIN_KEY);
  if (keyFromLink()) history.replaceState(null, "", location.pathname + location.search);
  $("#app").hidden = true; $("#reader").hidden = true; $("#login").hidden = false;
  $("#loginErr").textContent = msg && msg !== "Senha incorreta." ? msg : "";
}
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pin = $("#pin").value.trim(); if (!pin) return;
  const btn = e.submitter; btn.disabled = true; $("#loginErr").textContent = "";
  store.set(PIN_KEY, pin);
  try { await api("health"); await api("items?cursor=&since=" + encodeURIComponent(new Date().toISOString())); start(); }
  catch (err) { store.del(PIN_KEY); $("#loginErr").textContent = err.message; }
  finally { btn.disabled = false; }
});

/* ================= navegação ================= */
const TITLES = { hoje: "Hoje", pilha: "Pilha", numeros: "Números" };
function go(v) {
  S.view = v;
  $$(".tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  $$(".view").forEach((s) => (s.hidden = s.id !== "v-" + v));
  $("#viewTitle").textContent = TITLES[v];
  render(); window.scrollTo(0, 0);
}
$$(".tabbar button").forEach((b) => b.addEventListener("click", () => go(b.dataset.v)));
$("#syncBtn").addEventListener("click", () => sync());
window.addEventListener("scroll", () => $(".head").classList.toggle("scrolled", window.scrollY > 8), { passive: true });
function render() {
  if (S.view === "hoje") renderHoje(); else if (S.view === "pilha") renderPilha(); else renderNumeros();
  syncLabel();
}

/* ================= HOJE ================= */
// quanto tempo você tem → faixa de minutos do artigo
const BUDGETS = [[5, "5 min", 0, 7], [15, "15 min", 5, 18], [30, "30 min", 14, 36], [60, "1 h+", 30, Infinity]];
const MOODS = [["tanto", "Tanto faz"], ["pt", "Português"], ["en", "English"], ["fundo", "Profundo"]];
const NEWSY = new Set(["Newsletter", "Social Media"]);
// semente do dia: a sugestão fica parada durante o dia e muda com "outra"
function rnd(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }
function skipped() { const s = store.get(SKIP_KEY); return s && s.d === todayISO() ? new Set(s.ids) : new Set(); }
function skip(id) { const s = skipped(); s.add(id); store.set(SKIP_KEY, { d: todayISO(), ids: [...s] }); }

function weight(x) {
  const age = days(x.c);
  // newsletter perde o frescor rápido (meia-vida de 2 semanas); ensaio e artigo envelhecem devagar
  const fresh = NEWSY.has(x.ty) ? Math.max(0.12, 0.5 ** (age / 14)) : Math.max(0.35, 0.5 ** (age / 200));
  const prio = x.s === "high" ? 1 : 0.5;
  return prio * fresh * (0.55 + 0.45 * rnd(x.id + todayISO() + S.nonce));
}
function pool() {
  const [, , lo, hi] = BUDGETS.find((b) => b[0] === S.budget);
  const sk = skipped();
  return [...S.items.values()].filter((x) => {
    if (!isTodo(x) || sk.has(x.id)) return false;
    const m = mins(x); if (m == null || m < lo || m > hi) return false;
    if (S.mood === "pt" && x.lg !== "pt") return false;
    if (S.mood === "en" && x.lg !== "en") return false;
    if (S.mood === "fundo" && NEWSY.has(x.ty)) return false;
    return true;
  });
}
function picks() {
  const p = pool().map((x) => [weight(x), x]).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
  const top = p.slice(0, 3);
  // do fundo da pilha: algo antigo e marcado como prioridade, que a ordem normal nunca alcança
  const old = p.filter((x) => !top.includes(x) && x.s === "high" && days(x.c) > 90);
  const deep = old.length ? old[Math.floor(rnd(todayISO() + S.nonce + "fundo") * old.length)] : null;
  return { top, deep, total: p.length };
}

function renderHoje() {
  const root = $("#v-hoje");
  if (!S.items.size) {
    const n = S.firstLoad || 0;
    root.innerHTML = `<div class="loadbar">${S.loading ? `Trazendo sua pilha do Notion…<br>${num(n)} artigos até agora` : "Nada na pilha ainda."}
      ${S.loading ? `<div class="prog"><i style="width:${Math.min(96, (n / 3800) * 100)}%"></i></div>` : ""}</div>`;
    return;
  }
  const pos = store.get(POS_KEY) || {};
  const reading = [...S.items.values()].filter((x) => x.s === "ongoing")
    .sort((a, b) => (pos[b.id]?.t || 0) - (pos[a.id]?.t || 0));
  const { top, deep, total } = picks();
  const nq = queue().length;
  root.innerHTML = `
    ${nq ? `<button class="card note2 tap" type="button" id="qOpen"><span><b>${nq} por enviar</b><small>Ações guardadas neste aparelho</small></span><span class="go">Ver</span></button>` : ""}
    ${new Date().getDay() === 0 ? `<button class="card note2 tap" type="button" id="wkOpen"><span><b>Sua semana</b><small>O que você leu e o que ficou</small></span><span class="go">Abrir</span></button>` : ""}
    ${reading.length ? `<div class="sect sm"><h2>Continuar</h2><span>${reading.length}</span></div>
      <div class="list">${reading.slice(0, S.allReading ? 99 : 3).map((x) => contRow(x, pos[x.id]?.p || 0)).join("")}</div>
      ${reading.length > 3 && !S.allReading ? `<button class="btn quiet more" type="button" id="allR">Ver os ${reading.length}</button>` : ""}` : ""}
    <div class="sect sm"><h2>Quanto tempo você tem?</h2></div>
    <div class="seg glass time">${BUDGETS.map(([v, l]) => `<button type="button" data-b="${v}" aria-pressed="${S.budget === v}">${l}</button>`).join("")}</div>
    <div class="chips">${MOODS.map(([v, l]) => `<button class="chip" type="button" data-m="${v}" aria-pressed="${S.mood === v}">${l}</button>`).join("")}</div>
    ${top.length ? top.map((x) => suggCard(x)).join("") : `<div class="empty">Nada nessa faixa. Tente outro tempo ou outro filtro.</div>`}
    ${deep ? `<div class="sect sm"><h2>Do fundo da pilha</h2><span>${fmtDate(deep.c)}</span></div>${suggCard(deep, true)}` : ""}
    ${total > 3 ? `<p class="note" style="text-align:center;color:var(--muted);font-size:14px;margin-top:16px">${num(total)} artigos cabem nesse tempo</p>` : ""}`;
  $$("[data-b]", root).forEach((b) => b.onclick = () => { haptic(); S.budget = +b.dataset.b; savePref(); renderHoje(); });
  $$("[data-m]", root).forEach((b) => b.onclick = () => { haptic(); S.mood = b.dataset.m; savePref(); renderHoje(); });
  $$("[data-open]", root).forEach((b) => b.onclick = () => openReader(b.dataset.open));
  $("#qOpen", root)?.addEventListener("click", openQueue);
  $("#wkOpen", root)?.addEventListener("click", openWeek);
  $("#allR", root)?.addEventListener("click", () => { S.allReading = true; renderHoje(); });
  $$("[data-swap]", root).forEach((b) => b.onclick = () => { haptic(); skip(b.dataset.swap); renderHoje(); });
  // deixa os sugeridos prontos para ler sem internet
  for (const x of [...reading.slice(0, 3), ...top]) prefetch(x.id);
}
function contRow(x, p) {
  const pc = Math.round(p * 100);
  return `<button class="cont tap" type="button" data-open="${x.id}">
    <span class="nm">${esc(x.t)}</span><span class="pct">${pc ? pc + "%" : ""}</span>
    <span class="meta">${esc([byLine(x), minTxt(mins(x))].filter(Boolean).join(" · "))}</span>
    ${pc ? `<span class="prog"><i style="width:${pc}%"></i></span>` : ""}</button>`;
}
function suggCard(x, old) {
  const tags = shelfNames(x);
  return `<div class="card sugg${old ? " old" : ""}">
    <div class="ey">${[x.pf || x.ty, minTxt(mins(x)), x.s === "high" ? "prioridade" : null].filter(Boolean).map(esc).join('<i class="dot"></i>')}</div>
    <button class="ttl tap" type="button" data-open="${x.id}">${esc(x.t)}</button>
    <div class="by">${esc([x.a, fmtDate(x.pub || x.c)].filter(Boolean).join(" · "))}</div>
    ${x.sum ? `<p class="sm">${esc(x.sum)}</p>` : ""}
    ${tags.length ? `<div class="tags">${tags.map((t) => `<span class="pill">${esc(t)}</span>`).join("")}</div>` : ""}
    <div class="acts"><button class="btn primary" type="button" data-open="${x.id}">Ler</button>
      ${old ? "" : `<button class="btn" type="button" data-swap="${x.id}">Outra</button>`}</div>
  </div>`;
}
function savePref() { store.set(PREF_KEY, { budget: S.budget, mood: S.mood }); }

/* ================= PILHA ================= */
const TYPES = [["Newsletter", "Newsletters"], ["Article", "Artigos"], ["outros", "Outros"]];
const SORTS = [["new", "Recentes"], ["short", "Curtos"], ["old", "Antigos"]];
function renderPilha() {
  const root = $("#v-pilha");
  const f = S.f;
  const all = [...S.items.values()].filter((x) => x.s !== "done");
  const t = norm(f.q).split(/\s+/).filter(Boolean);
  let list = all.filter((x) => {
    if (f.prio && x.s !== "high" && x.s !== "ongoing") return false;
    if (f.lg && x.lg !== f.lg) return false;
    if (f.ty === "outros" ? ["Newsletter", "Article"].includes(x.ty) : f.ty && x.ty !== f.ty) return false;
    if (t.length) { const h = norm([x.t, x.a, x.pf, x.sum, ...shelfNames(x, 9)].join(" ")); if (!t.every((w) => h.includes(w))) return false; }
    return true;
  });
  const cmp = { new: (a, b) => (b.c > a.c ? 1 : -1), old: (a, b) => (a.c > b.c ? 1 : -1), short: (a, b) => (mins(a) ?? 999) - (mins(b) ?? 999) }[f.sort];
  list.sort(cmp);
  const totalMin = list.reduce((s, x) => s + (mins(x) || 0), 0);
  const tri = triageList().length;
  root.innerHTML = `
    ${tri && !f.q ? `<button class="card note2 tap" type="button" id="triOpen"><span><b>Triagem</b><small>${num(tri)} ${tri === 1 ? "artigo passou" : "artigos passaram"} da validade</small></span><span class="go">Começar</span></button>` : ""}
    <div class="search glass"><svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input type="search" id="q" placeholder="Título, autor, tema…" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="chips">
      <button class="chip" type="button" data-prio aria-pressed="${f.prio}">Prioridade</button>
      <button class="chip" type="button" data-lg="pt" aria-pressed="${f.lg === "pt"}">Português</button>
      <button class="chip" type="button" data-lg="en" aria-pressed="${f.lg === "en"}">English</button>
      ${TYPES.map(([v, l]) => `<button class="chip" type="button" data-ty="${v}" aria-pressed="${f.ty === v}">${l}</button>`).join("")}
    </div>
    <div class="seg glass">${SORTS.map(([v, l]) => `<button type="button" data-sort="${v}" aria-pressed="${f.sort === v}">${l}</button>`).join("")}</div>
    <div class="sect sm"><h2>${num(list.length)} ${list.length === 1 ? "artigo" : "artigos"}</h2><span>${totalMin ? "≈ " + minTxt(totalMin) : ""}</span></div>
    ${list.length ? `<div class="list">${list.slice(0, f.show).map(row).join("")}</div>` : `<div class="empty">Nada encontrado.</div>`}
    ${list.length > f.show ? `<button class="btn more" type="button" id="more">Mostrar mais</button>` : ""}`;
  $("#triOpen", root)?.addEventListener("click", openTriage);
  const q = $("#q", root);
  q.oninput = () => { f.q = q.value; f.show = 60; clearTimeout(renderPilha.h); renderPilha.h = setTimeout(() => { renderPilha(); const n = $("#q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 180); };
  $("[data-prio]", root).onclick = () => { f.prio = !f.prio; f.show = 60; renderPilha(); };
  $$("[data-lg]", root).forEach((b) => b.onclick = () => { f.lg = f.lg === b.dataset.lg ? null : b.dataset.lg; f.show = 60; renderPilha(); });
  $$("[data-ty]", root).forEach((b) => b.onclick = () => { f.ty = f.ty === b.dataset.ty ? null : b.dataset.ty; f.show = 60; renderPilha(); });
  $$("[data-sort]", root).forEach((b) => b.onclick = () => { f.sort = b.dataset.sort; renderPilha(); });
  $$("[data-open]", root).forEach((b) => b.onclick = () => openReader(b.dataset.open));
  $("#more", root)?.addEventListener("click", () => { f.show += 80; renderPilha(); });
}
function row(x) {
  const m = mins(x);
  return `<button class="row tap" type="button" data-open="${x.id}">
    <span><span class="nm">${esc(x.t)}</span><span class="meta">${esc([byLine(x), fmtDate(x.c)].filter(Boolean).join(" · "))}</span></span>
    <span class="min">${x.s === "ongoing" ? "<b>LENDO</b>" : x.s === "high" ? "<b>PRIORIDADE</b>" : ""}${m ? minTxt(m) : ""}</span></button>`;
}

/* ================= TRIAGEM ================= */
// validade: newsletter e rede social, 45 dias; o resto, 1 ano. Prioridades e o que está em leitura não vencem.
function triageList() {
  const keep = store.get(KEEP_KEY) || {};
  return [...S.items.values()].filter((x) => x.s === "low" && days(x.c) > (NEWSY.has(x.ty) ? 45 : 365) && !(keep[x.id] > Date.now()))
    .sort((a, b) => (NEWSY.has(b.ty) - NEWSY.has(a.ty)) || (a.c > b.c ? 1 : -1));
}
function openTriage() {
  const x = triageList()[0];
  if (!x) { closeSheet(); toast("Triagem em dia"); render(); return; }
  openSheet(`<div class="tri"><div class="eyebrow">Triagem · faltam ${num(triageList().length)}</div><h2>${esc(x.t)}</h2>
    <div class="by" style="color:var(--muted)">${esc([byLine(x), minTxt(mins(x)), "salvo em " + fmtDate(x.c)].filter(Boolean).join(" · "))}</div>
    ${x.sum ? `<p class="sm">${esc(x.sum)}</p>` : ""}
    <div class="btnrow"><button class="btn danger" type="button" id="tNo">Dispensar</button>
      <button class="btn" type="button" id="tKeep">Manter</button>
      <button class="btn primary" type="button" id="tUp">Prioridade</button></div>
    <p class="cap" style="color:var(--muted);font-size:14px;margin-top:14px">Dispensar tira da pilha sem contar como lido. Manter guarda por mais 90 dias.</p></div>`, (root) => {
    const act = (fn) => async () => {
      $$("button", root).forEach((b) => (b.disabled = true)); haptic();
      try { await fn(); saveItems(); render(); openTriage(); }
      catch (e) { toast(e.message, true); $$("button", root).forEach((b) => (b.disabled = false)); }
    };
    $("#tKeep", root).onclick = act(async () => { const k = store.get(KEEP_KEY) || {}; k[x.id] = Date.now() + 90 * 864e5; store.set(KEEP_KEY, k); });
    $("#tUp", root).onclick = act(async () => { await write("status", { id: x.id, s: "high" }); x.s = "high"; });
    $("#tNo", root).onclick = act(async () => {
      const r = await write("dismiss", { id: x.id }); S.items.delete(x.id);
      toast("Dispensado", false, { label: "Desfazer", fn: async () => {
        try {
          if (r.queued && inQueue(r.qid)) dequeue(r.qid); else await api("undismiss", { id: x.id, s: "low" });
          S.items.set(x.id, x); saveItems(); render(); if (!$("#sheet").hidden) openTriage();
        } catch (e) { toast(e.message, true); }
      } });
    });
  });
}

/* ================= NÚMEROS ================= */
const isoOf = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d); };
const yearAgo = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11); return isoOf(d); };
const scoreNum = (s) => { const n = (String(s || "").match(/⭐/g) || []).length; return n ? n + (/½/.test(s) ? 0.5 : 0) : null; };
async function loadRead(force) {
  if (!S.read) { const c = await kv.get("read"); if (c) { S.read = c.items; S.readWhen = c.at; } }
  if (!force && S.read && Date.now() - S.readWhen < 3e5) return;
  const out = []; let cursor = null;
  do { const r = await api("read?" + qs({ since: yearAgo(), cursor })); out.push(...r.items); cursor = r.next; } while (cursor);
  S.read = out; S.readWhen = Date.now(); await kv.set("read", { items: out, at: S.readWhen });
}
function renderNumeros() {
  const root = $("#v-numeros");
  if (!renderNumeros.busy && (!S.read || Date.now() - S.readWhen > 3e5)) {
    renderNumeros.busy = true; S.readErr = null;
    loadRead().catch((e) => { S.readErr = e.message; S.readWhen = Date.now(); }).finally(() => { if (S.view === "numeros") renderNumeros(); renderNumeros.busy = false; });
  }
  if (!S.read) { root.innerHTML = `<div class="loadbar">${esc(S.readErr || "Somando suas leituras…")}</div>`; return; }
  const all = S.read, wk = all.filter((x) => x.done >= weekStart()), mo = all.filter((x) => x.done.slice(0, 7) === todayISO().slice(0, 7));
  const tot = (l) => l.reduce((n, x) => n + (mins(x) || 0), 0);
  const sc = all.map((x) => scoreNum(x.sc)).filter(Boolean);
  const stat = (v, k, n) => `<div class="card stat" style="margin:0"><div class="v">${v}</div><div class="k">${k}</div><div class="n">${n || "&nbsp;"}</div></div>`;
  const bars = (rows) => { const mx = Math.max(1, ...rows.map((r) => r[1])); return `<div class="card"><div class="bars">${rows.map(([l, n]) => `<div class="barrow"><span class="lbl">${esc(l)}</span><span class="track"><i class="fill" style="width:${(n / mx) * 100}%"></i></span><b>${num(n)}</b></div>`).join("")}</div></div>`; };
  const top = (fn) => { const m = new Map(); for (const x of all) for (const k of fn(x)) if (k) m.set(k, (m.get(k) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6); };
  const months = []; const d = new Date(); d.setDate(1);
  for (let i = 0; i < 12; i++) { const k = isoOf(d).slice(0, 7); months.push([`${MESES[d.getMonth()]} ${k.slice(2, 4)}`, all.filter((x) => x.done.startsWith(k)).length]); d.setMonth(d.getMonth() - 1); }
  const pf = top((x) => [x.pf]), sh = top((x) => shelfNames(x, 9));
  root.innerHTML = `
    ${S.readErr ? `<p style="color:var(--muted);text-align:center">${esc(S.readErr)} Mostrando a última leitura guardada.</p>` : ""}
    <div class="stats">${stat(num(wk.length), "nesta semana", minTxt(tot(wk) || null))}${stat(num(mo.length), "neste mês", minTxt(tot(mo) || null))}
      ${stat(num(all.length), "em 12 meses", minTxt(tot(all) || null))}${stat(sc.length ? (sc.reduce((a, b) => a + b, 0) / sc.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "–", "nota média", sc.length ? `${num(sc.length)} com nota` : "")}</div>
    <button class="btn big" type="button" id="wk" style="margin-top:14px">Resumo da semana</button>
    <div class="sect sm"><h2>Lidos por mês</h2></div>${bars(months)}
    ${pf.length ? `<div class="sect sm"><h2>De onde você mais lê</h2></div>${bars(pf)}` : ""}
    ${sh.length ? `<div class="sect sm"><h2>Temas</h2></div>${bars(sh)}` : ""}
    ${all.length ? `<div class="sect sm"><h2>Últimos lidos</h2></div><div class="list">${all.slice(0, 15).map(readRow).join("")}</div>` : ""}`;
  $("#wk", root).onclick = openWeek;
  $$("[data-read]", root).forEach((b) => b.onclick = () => openReader(b.dataset.read));
}
const readRow = (x) => `<button class="row tap" type="button" data-read="${x.id}"><span><span class="nm">${esc(x.t)}</span><span class="meta">${esc([byLine(x), fmtDate(x.done)].filter(Boolean).join(" · "))}</span></span><span class="min">${scoreNum(x.sc) ? scoreNum(x.sc).toLocaleString("pt-BR") + " ★" : ""}</span></button>`;
async function openWeek() {
  openSheet(`<div class="eyebrow">Sua semana</div><div class="loadbar">Juntando ideias e grifos…</div>`);
  const body = $("#sheetBody"), run = (openWeek.run = {});
  try {
    await loadRead(true);
    const wk = S.read.filter((x) => x.done >= weekStart());
    const arts = [];
    for (const x of wk.slice(0, 12)) arts.push([x, await api("article?id=" + x.id).catch(() => null)]);
    if (openWeek.run !== run || $("#sheet").hidden || !$(".loadbar", body)) return;
    const hl = arts.reduce((n, [, a]) => n + (a?.highlights?.length || 0), 0);
    body.innerHTML = `<div class="eyebrow">Sua semana</div>
      <h2>${wk.length ? `${wk.length} ${wk.length === 1 ? "artigo lido" : "artigos lidos"}` : "Nada lido nesta semana ainda"}</h2>
      ${wk.length ? `<div style="color:var(--muted)">${[minTxt(wk.reduce((n, x) => n + (mins(x) || 0), 0) || null), hl ? `${hl} ${hl === 1 ? "grifo" : "grifos"}` : ""].filter(Boolean).join(" · ")}</div>` : ""}
      ${arts.map(([x, a]) => `<div class="card"><h3>${esc(x.t)}</h3><div class="cap">${esc([byLine(x), scoreNum(x.sc) ? scoreNum(x.sc).toLocaleString("pt-BR") + " ★" : ""].filter(Boolean).join(" · "))}</div>
        ${a?.idea ? `<p style="margin:0 0 10px">${esc(a.idea)}</p>` : ""}${(a?.highlights || []).slice(0, 3).map((h) => `<div class="hl" style="margin-top:8px">${esc(h.text)}</div>`).join("")}</div>`).join("")}
      ${wk.length > 12 ? `<p style="color:var(--muted)">E mais ${wk.length - 12}.</p>` : ""}`;
  } catch (e) { if (openWeek.run === run) { closeSheet(); toast(e.message, true); } }
}

/* ================= folha ================= */
function openSheet(html, onMount) {
  const sh = $("#sheet"), bg = $("#sheetBg");
  $("#sheetBody").innerHTML = html;
  sh.hidden = false; bg.hidden = false; sh.scrollTop = 0;
  requestAnimationFrame(() => { sh.classList.add("on"); bg.classList.add("on"); });
  onMount && onMount($("#sheetBody"));
}
function closeSheet() {
  const sh = $("#sheet"), bg = $("#sheetBg");
  sh.classList.remove("on"); bg.classList.remove("on");
  setTimeout(() => { if (!sh.classList.contains("on")) { sh.hidden = true; bg.hidden = true; } }, 260);
}
$("#sheetBg").addEventListener("click", closeSheet);
(() => {
  let y0 = null, dy = 0; const sh = $("#sheet");
  sh.addEventListener("touchstart", (e) => { if (sh.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  sh.addEventListener("touchmove", (e) => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 0) { sh.style.transition = "none"; sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  sh.addEventListener("touchend", () => { if (y0 == null) return; sh.style.transition = ""; sh.style.transform = ""; if (dy > 110) closeSheet(); y0 = null; });
})();
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (!$("#sheet").hidden) closeSheet(); else if (S.art) history.back(); } });

/* ================= LEITOR ================= */
const artKey = (id) => "art:" + id;
async function prefetch(id) {
  if (prefetch.busy?.has(id)) return;
  (prefetch.busy ||= new Set()).add(id);
  try {
    const c = await kv.get(artKey(id));
    if (c && Date.now() - new Date(c.readAt) < 6 * 3600e3) return;
    await kv.set(artKey(id), await api("article?id=" + id));
  } catch {} finally { prefetch.busy.delete(id); }
}
function setReading(on) {
  const r = $("#reader");
  if (on) { r.hidden = false; requestAnimationFrame(() => r.classList.add("on")); document.body.style.overflow = "hidden"; }
  else { r.classList.remove("on"); document.body.style.overflow = ""; setTimeout(() => { if (!r.classList.contains("on")) r.hidden = true; }, 300); }
}
async function openReader(id) {
  haptic();
  const x = S.items.get(id) || { id, t: "", s: null };
  S.item = x; S.art = null; S.started = x.s === "ongoing";
  $("#rTitle").textContent = x.t;
  $("#rWrap").innerHTML = header(x) + `<div class="loadbar">Abrindo…</div>`;
  $("#reader").scrollTop = 0; $("#reader").classList.remove("past"); $("#rLine").style.width = "0";
  setReading(true);
  if (!history.state?.reader) history.pushState({ reader: id }, "");
  const cached = await kv.get(artKey(id));
  if (S.item?.id !== id) return;
  if (cached) showArticle(withPending(cached, id), true);
  try {
    await flush();
    const a = withPending(await api("article?id=" + id), id);
    kv.set(artKey(id), a);
    if (S.item?.id !== id) return;
    // só redesenha se algo mudou (grifos feitos em outro aparelho, por exemplo), para não pular a rolagem
    if (!cached || JSON.stringify(cached.highlights) !== JSON.stringify(a.highlights) || cached.body.length !== a.body.length) showArticle(a, !!cached);
    else S.art = a;
    // um artigo já lido (aberto pelos Números) não volta para a pilha
    S.item = { ...x, ...pickItem(a), done: a.done };
    if (a.s !== "done") S.items.set(id, S.item); else S.items.delete(id);
    applyQueue(); drawEnd();
  } catch (e) {
    if (!cached) $("#rWrap").innerHTML = header(x) + `<div class="empty">${esc(e.message)}${x.u ? `<br><br><a class="btn" href="${esc(x.u)}" target="_blank" rel="noopener">Abrir o original</a>` : ""}</div>`;
  }
}
const pickItem = (a) => ({ t: a.t, a: a.a, pf: a.pf, ty: a.ty, lg: a.lg, s: a.s, sc: a.sc, w: a.w, c: a.c, pub: a.pub, sh: a.sh, u: a.u, sum: a.sum });
function header(x) {
  return `<div class="ey">${esc([x.pf || x.ty, minTxt(mins(x))].filter(Boolean).join(" · "))}</div>
    <h1 class="rh">${esc(x.t)}</h1>
    <div class="by">${esc([x.a, fmtDate(x.pub || x.c)].filter(Boolean).join(" · "))}</div>`;
}
function showArticle(a, keepScroll) {
  S.art = a;
  const top = $("#reader").scrollTop;
  $("#rTitle").textContent = a.t;
  $("#rWrap").innerHTML = header(a)
    + (a.cover ? `<img class="cover" src="${esc(a.cover)}" alt="" loading="lazy" onerror="this.remove()">` : "")
    + `<div class="rbody" id="rBody">${blocksHtml(a.body)}</div>`
    + `<div class="rend" id="rEnd"></div>`;
  markAll();
  drawEnd();
  $$("#rBody a").forEach((l) => { l.target = "_blank"; l.rel = "noopener"; });
  if (keepScroll && top > 0) $("#reader").scrollTop = top;
  else resume();
}
const richHtml = (r) => (r || []).map((t) => {
  let s = esc(t.x).replace(/\n/g, "<br>");
  if (t.c) s = `<code>${s}</code>`; if (t.b) s = `<strong>${s}</strong>`; if (t.i) s = `<em>${s}</em>`; if (t.s) s = `<s>${s}</s>`;
  if (t.h && /^https?:/.test(t.h)) s = `<a href="${esc(t.h)}">${s}</a>`;
  return s;
}).join("");
function blocksHtml(blocks) {
  let out = "", list = null;
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const b of blocks) {
    const lt = b.k === "li" ? "ul" : b.k === "ol" ? "ol" : null;
    if (lt !== list) { close(); if (lt) { out += `<${lt}>`; list = lt; } }
    if (lt) { out += `<li>${richHtml(b.r)}</li>`; continue; }
    if (b.k === "p") out += (b.r && b.r.length) ? `<p>${richHtml(b.r)}</p>` : "";
    else if (b.k === "h1") out += `<h2>${richHtml(b.r)}</h2>`;
    else if (b.k === "h2") out += `<h3>${richHtml(b.r)}</h3>`;
    else if (b.k === "h3") out += `<h4>${richHtml(b.r)}</h4>`;
    else if (b.k === "q") out += `<blockquote>${richHtml(b.r)}</blockquote>`;
    else if (b.k === "code") out += `<pre><code>${esc((b.r || []).map((t) => t.x).join(""))}</code></pre>`;
    else if (b.k === "hr") out += "<hr>";
    else if (b.k === "img") out += `<figure><img src="${esc(b.src)}" alt="" loading="lazy" onerror="this.parentNode.remove()">${b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : ""}</figure>`;
    else if (b.k === "link" && /^https?:/.test(b.h)) out += `<p><a href="${esc(b.h)}">${esc(b.h.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60))}</a></p>`;
  }
  close();
  return out;
}

/* ---------- grifos no texto ---------- */
const squash = (s) => s.replace(/\s+/g, " ").trim();
// marca um trecho dentro de um bloco, mesmo atravessando negrito/itálico/links
function wrapRange(el, start, end, hid, pending) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = []; let n, pos = 0;
  while ((n = walker.nextNode())) { nodes.push([n, pos, pos + n.data.length]); pos += n.data.length; }
  for (const [node, a, b] of nodes) {
    if (b <= start || a >= end) continue;
    let t = node;
    const s = Math.max(0, start - a), e = Math.min(node.data.length, end - a);
    if (e < t.data.length) t.splitText(e);
    if (s > 0) t = t.splitText(s);
    const m = document.createElement("mark"); m.dataset.h = hid; if (pending) m.className = "pending";
    t.parentNode.insertBefore(m, t); m.appendChild(t);
  }
}
// procura o trecho em cada parágrafo (ignorando diferenças de espaços); trechos de vários parágrafos são marcados por partes
function markText(text, hid, pending) {
  const body = $("#rBody"); if (!body) return false;
  const parts = String(text).split(/\n+/).map(squash).filter((p) => p.length >= 2);
  let found = false;
  for (const part of parts) {
    for (const el of $$("p,li,blockquote,h2,h3,h4", body)) {
      const raw = el.textContent;
      // mapa entre o texto "espremido" e as posições reais
      const map = []; let sq = "", prevSpace = true;
      for (let i = 0; i < raw.length; i++) {
        const sp = /\s/.test(raw[i]);
        if (sp && prevSpace) continue;
        sq += sp ? " " : raw[i]; map.push(i); prevSpace = sp;
      }
      const at = sq.indexOf(part);
      if (at < 0) continue;
      wrapRange(el, map[at], map[at + part.length - 1] + 1, hid, pending);
      found = true; break;
    }
  }
  return found;
}
function markAll() {
  (S.art.highlights || []).forEach((h, i) => markText(h.text, "h" + i));
  bindMarks();
}
function bindMarks() {
  $$("#rBody mark").forEach((m) => m.onclick = (e) => {
    if (!window.getSelection().isCollapsed) return;
    e.preventDefault();
    const i = +m.dataset.h.slice(1); const h = S.art.highlights[i]; if (h) openHighlight(h);
  });
}
function drawEnd() {
  const a = S.art, root = $("#rEnd"); if (!root) return;
  const hs = a.highlights || [];
  root.innerHTML = `
    ${hs.length ? `<div class="sect sm"><h2>Seus grifos</h2><span>${hs.length}</span></div>
      <div class="hls">${hs.map((h, i) => `<button class="hl tap" type="button" data-hl="${i}">${esc(h.text)}${h.note ? `<span class="n">→ ${esc(h.note)}</span>` : ""}</button>`).join("")}</div>` : ""}
    ${a.idea ? `<div class="sect sm"><h2>Minha leitura</h2></div><div class="card">${esc(a.idea)}</div>` : ""}
    <div style="margin-top:28px;display:grid;gap:10px">
      ${S.item?.s === "done" ? `<div class="empty" style="padding:10px">Lido${S.item.done ? " em " + fmtDate(S.item.done) : ""}.</div>`
        : `<button class="btn primary big" type="button" id="rDone">${icon("check")}Terminei</button>`}
      ${a.u ? `<a class="btn quiet" href="${esc(a.u)}" target="_blank" rel="noopener">${icon("link")}Abrir o original</a>` : ""}
    </div>`;
  $$("[data-hl]", root).forEach((b) => b.onclick = () => openHighlight(hs[+b.dataset.hl]));
  $("#rDone", root)?.addEventListener("click", openDone);
}
function openHighlight(h) {
  openSheet(`<div class="eyebrow">Grifo</div>
    <div class="hl" style="margin-top:8px">${esc(h.text)}${h.note ? `<span class="n">→ ${esc(h.note)}</span>` : ""}</div>
    <div class="btnrow" style="margin-top:16px">
      <button class="btn" type="button" id="hlCopy">Copiar</button>
      <button class="btn danger" type="button" id="hlDel">Apagar grifo</button>
    </div>`, (root) => {
    $("#hlCopy", root).onclick = async () => { try { await navigator.clipboard.writeText(h.text); toast("Copiado"); } catch {} closeSheet(); };
    $("#hlDel", root).onclick = async (e) => {
      e.currentTarget.disabled = true;
      try {
        if (h.qid && inQueue(h.qid)) {
          dequeue(h.qid); S.art.highlights = S.art.highlights.filter((x) => x !== h);
          kv.set(artKey(S.item.id), S.art); redrawMarks(); closeSheet(); toast("Grifo apagado"); return;
        }
        if (!h.ids?.length) throw new Error("Ainda salvando este grifo. Tente em alguns segundos.");
        // era o último grifo: apaga também o título "Grifos" que a Pauta criou
        const last = S.art.highlights.length === 1 && S.art.grifosHead;
        await api("unhighlight", { ids: [...h.ids, ...(last ? [S.art.grifosHead] : [])] });
        if (last) { S.art.hasGrifos = false; S.art.grifosHead = null; }
        S.art.highlights = S.art.highlights.filter((x) => x !== h);
        kv.set(artKey(S.art.id || S.item.id), S.art);
        redrawMarks(); closeSheet(); toast("Grifo apagado");
      } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
    };
  });
}
function redrawMarks() {
  $$("#rBody mark").forEach((m) => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); });
  markAll(); drawEnd();
}

/* ---------- seleção → grifar ---------- */
let selText = "";
document.addEventListener("selectionchange", () => {
  const sel = window.getSelection();
  const body = $("#rBody");
  const ok = S.art && body && !sel.isCollapsed && sel.rangeCount && body.contains(sel.getRangeAt(0).commonAncestorContainer);
  const t = ok ? sel.toString().trim() : "";
  if (t.length >= 3) selText = t;
  $("#selbar").classList.toggle("on", t.length >= 3);
});
// tocar nos botões não pode desfazer a seleção antes do clique
for (const b of ["#selMark", "#selNote"]) $(b).addEventListener("pointerdown", (e) => e.preventDefault());
$("#selMark").addEventListener("click", () => doHighlight(selText));
$("#selNote").addEventListener("click", () => {
  const t = selText;
  window.getSelection().removeAllRanges(); $("#selbar").classList.remove("on");
  openSheet(`<div class="eyebrow">Grifar com nota</div>
    <div class="hl" style="margin-top:8px">${esc(t)}</div>
    <textarea class="ideabox" id="nt" placeholder="Sua nota" style="margin-top:12px"></textarea>
    <button class="btn primary big" type="button" id="ntOk" style="margin-top:12px">Grifar</button>`, (root) => {
    setTimeout(() => $("#nt", root).focus(), 300);
    $("#ntOk", root).onclick = () => { closeSheet(); doHighlight(t, $("#nt", root).value.trim()); };
  });
});
async function doHighlight(text, note) {
  if (!text || !S.art) return;
  haptic();
  window.getSelection().removeAllRanges(); $("#selbar").classList.remove("on");
  const a = S.art, id = S.item.id;
  const h = { text, note: note || null, ids: null };
  a.highlights = [...(a.highlights || []), h];
  const hid = "h" + (a.highlights.length - 1);
  markText(text, hid, true); bindMarks();
  try {
    const r = await write("highlight", { id, text, note, hasGrifos: a.hasGrifos });
    if (r.queued) {
      if (inQueue(r.qid)) h.qid = r.qid;
      kv.set(artKey(id), a); if (S.art === a) drawEnd();
      toast("Grifo guardado, envio quando houver internet", false, { label: "Desfazer", fn: () => undoHighlight(h) });
      return;
    }
    h.ids = r.ids;
    if (r.head) { a.hasGrifos = true; a.grifosHead = r.head; h.head = r.head; }
    $$(`#rBody mark[data-h="${hid}"]`).forEach((m) => m.classList.remove("pending"));
    kv.set(artKey(id), a); drawEnd();
    toast("Grifado no Notion", false, { label: "Desfazer", fn: () => undoHighlight(h) });
  } catch (e) {
    a.highlights = a.highlights.filter((x) => x !== h); redrawMarks();
    toast(e.message, true);
  }
}
async function undoHighlight(h) {
  try {
    if (!S.art) throw new Error("Abra o artigo para apagar o grifo.");
    if (h.qid && inQueue(h.qid)) dequeue(h.qid);
    else     await api("unhighlight", { ids: [...(h.ids || []), ...(h.head ? [h.head] : [])] });
    if (h.head) { S.art.hasGrifos = false; S.art.grifosHead = null; }
    S.art.highlights = S.art.highlights.filter((x) => x !== h); kv.set(artKey(S.item.id), S.art);
    redrawMarks(); toast("Desfeito");
  } catch (e) { toast(e.message, true); }
}

/* ---------- rolagem: progresso e "lendo" ---------- */
const rd = $("#reader");
function progress() { const max = rd.scrollHeight - rd.clientHeight; return max > 0 ? Math.min(1, rd.scrollTop / max) : 0; }
rd.addEventListener("scroll", () => {
  if (!S.art) return;
  const p = progress();
  $("#rLine").style.width = (p * 100).toFixed(1) + "%";
  rd.classList.toggle("past", rd.scrollTop > 140);
  clearTimeout(rd.h);
  rd.h = setTimeout(() => {
    if (!S.item) return;   // fechou antes de salvar
    const pos = store.get(POS_KEY) || {};
    pos[S.item.id] = { p, t: Date.now() }; store.set(POS_KEY, pos);
    // passou de 15%: está lendo de verdade → "ongoing" no Notion
    if (p > 0.15 && !S.started && isTodo(S.item)) {
      S.started = true;
      const from = S.item.s;
      api("start", { id: S.item.id, from }).then(() => { S.item.s = "ongoing"; S.items.set(S.item.id, S.item); saveItems(); }).catch(() => { S.started = false; });
    }
  }, 400);
}, { passive: true });
function resume() {
  const p = (store.get(POS_KEY) || {})[S.item.id]?.p || 0;
  if (p > 0.03 && p < 0.97) {
    requestAnimationFrame(() => { rd.scrollTop = p * (rd.scrollHeight - rd.clientHeight); });
    toast(`Continuando de ${Math.round(p * 100)}%`);
  }
}
function closeReader() {
  stopSpeech();
  S.art = null; S.item = null; $("#selbar").classList.remove("on");
  setReading(false); render();
}
$("#rBack").addEventListener("click", () => { if (history.state?.reader) history.back(); else closeReader(); });
window.addEventListener("popstate", () => { if (S.art !== undefined && !$("#reader").hidden) { closeSheet(); closeReader(); } });
// deslizar da borda esquerda para a direita volta, como no iPhone
(() => {
  let x0 = null, y0 = 0, dx = 0;
  rd.addEventListener("touchstart", (e) => { const t = e.touches[0]; if (t.clientX < 28) { x0 = t.clientX; y0 = t.clientY; dx = 0; } }, { passive: true });
  rd.addEventListener("touchmove", (e) => { if (x0 == null) return; const t = e.touches[0]; dx = t.clientX - x0; if (Math.abs(t.clientY - y0) > 60) x0 = null; else if (dx > 0) { rd.style.transition = "none"; rd.style.transform = `translateX(${dx}px)`; } }, { passive: true });
  rd.addEventListener("touchend", () => { if (x0 == null) return; rd.style.transition = ""; rd.style.transform = ""; if (dx > 90) $("#rBack").click(); x0 = null; });
})();

/* ---------- ouvir: a voz do próprio aparelho ---------- */
const TTS = { on: false, run: 0, rate: 1, i: 0, els: [] };
function stopSpeech() {
  TTS.on = false; TTS.run++; window.speechSynthesis?.cancel();
  $$(".speaking").forEach((e) => e.classList.remove("speaking")); $("#player").hidden = true;
}
function startSpeech() {
  stopSpeech();
  TTS.els = $$("#rBody p,#rBody li,#rBody blockquote,#rBody h2,#rBody h3,#rBody h4").filter((e) => e.textContent.trim());
  if (!TTS.els.length) return toast("Não há texto para ouvir", true);
  const from = rd.scrollTop > 140 ? TTS.els.findIndex((e) => e.getBoundingClientRect().bottom > 90) : 0;
  TTS.i = Math.max(0, from); TTS.on = true;
  $("#player").hidden = false; $("#plToggle").textContent = "Pausar";
  speakBlock();
}
function speakBlock() {
  const run = ++TTS.run; speechSynthesis.cancel();
  $$(".speaking").forEach((e) => e.classList.remove("speaking"));
  const el = TTS.els[TTS.i]; if (!el) { stopSpeech(); return; }
  el.classList.add("speaking"); el.scrollIntoView({ block: "center", behavior: "smooth" });
  // frases curtas: alguns navegadores cortam falas longas
  const parts = el.textContent.match(/[^.!?…]+[.!?…]*\s*|[.!?…]+/g) || [el.textContent];
  const lang = { pt: "pt-BR", en: "en-US", es: "es-ES" }[S.item?.lg] || "pt-BR";
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === lang);
  let k = 0;
  const next = () => {
    if (run !== TTS.run) return;
    if (k >= parts.length) { TTS.i++; speakBlock(); return; }
    const u = new SpeechSynthesisUtterance(parts[k++]); u.lang = lang; u.rate = TTS.rate; if (voice) u.voice = voice;
    const t0 = performance.now(), fail = () => { if (run === TTS.run) { stopSpeech(); toast("O aparelho não conseguiu ler em voz alta", true); } };
    // aparelho sem voz "termina" na hora: para, em vez de correr até o fim do texto
    u.onend = () => (u.text.trim().length > 12 && performance.now() - t0 < 60 ? fail() : next());
    u.onerror = fail;
    TTS.u = u; speechSynthesis.speak(u);
  };
  next();
}
$("#plStop").onclick = stopSpeech;
$("#plToggle").onclick = () => {
  // pausar recomeça do parágrafo atual: o pause() nativo falha no iPhone
  if (TTS.on) { TTS.on = false; TTS.run++; speechSynthesis.cancel(); $("#plToggle").textContent = "Continuar"; }
  else { TTS.on = true; $("#plToggle").textContent = "Pausar"; speakBlock(); }
};
$("#plRate").onclick = () => { const r = [1, 1.25, 1.5, 0.85]; TTS.rate = r[(r.indexOf(TTS.rate) + 1) % r.length]; $("#plRate").textContent = TTS.rate.toLocaleString("pt-BR") + "×"; if (TTS.on) speakBlock(); };

/* ---------- menu do artigo ---------- */
$("#rMenu").addEventListener("click", () => {
  const x = S.item; if (!x) return;
  openSheet(`<div class="eyebrow">${esc(x.pf || x.ty || "Artigo")}</div><h2>${esc(x.t)}</h2>
    <div class="list menu" style="margin-top:14px">
      ${window.speechSynthesis && S.art ? `<button type="button" id="mSpeak">${icon("sound")}Ouvir</button>` : ""}
      ${x.u ? `<a href="${esc(x.u)}" target="_blank" rel="noopener">${icon("link")}Abrir o original</a>` : ""}
      ${navigator.share && x.u ? `<button type="button" id="mShare">${icon("share")}Compartilhar link</button>` : ""}
      ${x.s === "low" ? `<button type="button" data-s="high">${icon("up")}Marcar como prioridade</button>` : ""}
      ${x.s === "high" ? `<button type="button" data-s="low">${icon("down")}Tirar da prioridade</button>` : ""}
      ${x.s === "ongoing" ? `<button type="button" data-s="high">${icon("pause")}Parar de ler (volta para a pilha)</button>` : ""}
      ${x.s !== "done" ? `<button type="button" id="mDone">${icon("check")}Terminei</button>` : ""}
    </div>`, (root) => {
    $("#mSpeak", root)?.addEventListener("click", () => { closeSheet(); startSpeech(); });
    $("#mShare", root)?.addEventListener("click", () => navigator.share({ title: x.t, url: x.u }).catch(() => {}));
    $("#mDone", root)?.addEventListener("click", () => { closeSheet(); setTimeout(openDone, 280); });
    $$("[data-s]", root).forEach((b) => b.onclick = async () => {
      const s = b.dataset.s;
      try {
        await write("status", { id: x.id, s });
        x.s = s; S.items.set(x.id, x); saveItems(); S.started = s === "ongoing";
        if (s !== "ongoing") { const pos = store.get(POS_KEY) || {}; delete pos[x.id]; store.set(POS_KEY, pos); }
        closeSheet(); toast(s === "high" ? "Prioridade" : s === "low" ? "Fora da prioridade" : "Ok");
      } catch (e) { toast(e.message, true); }
    });
  });
});

/* ---------- Terminei ---------- */
function openDone() {
  const x = S.item; if (!x) return;
  let score = null;
  openSheet(`<div class="eyebrow">Terminei</div><h2>${esc(x.t)}</h2>
    <p class="ideaq">Que nota você dá?</p>
    <div class="stars" id="dScore">${SCORES.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="false">${l} ★</button>`).join("")}</div>
    <p class="ideaq">A ideia principal, em uma linha</p>
    <textarea class="ideabox" id="dIdea" placeholder="O que fica deste texto?"></textarea>
    <button class="btn primary big" type="button" id="dOk" style="margin-top:16px">${icon("check")}Marcar como lido</button>`, (root) => {
    $$("#dScore button", root).forEach((b) => b.onclick = () => {
      haptic(); score = score === b.dataset.v ? null : b.dataset.v;
      $$("#dScore button", root).forEach((o) => o.setAttribute("aria-pressed", o.dataset.v === score));
    });
    $("#dOk", root).onclick = async (e) => {
      e.currentTarget.disabled = true;
      const idea = $("#dIdea", root).value.trim();
      const prev = { s: x.s, sc: x.sc };
      try {
        const r = await write("done", { id: x.id, score, idea, date: todayISO() });
        haptic();
        S.items.delete(x.id); saveItems(); S.readWhen = 0;
        const pos = store.get(POS_KEY) || {}; delete pos[x.id]; store.set(POS_KEY, pos);
        closeSheet();
        if (history.state?.reader) history.back(); else closeReader();
        toast(r.queued ? "Lido, envio quando houver internet" : "Lido · salvo no Notion", false, { label: "Desfazer", fn: async () => {
          try {
            if (r.queued && inQueue(r.qid)) dequeue(r.qid);
            else await api("undo", { id: x.id, s: prev.s === "ongoing" ? "ongoing" : prev.s, sc: score ? prev.sc : undefined, ids: (sent[r.qid] || r).ids });
            S.items.set(x.id, { ...x, s: prev.s, sc: prev.sc }); saveItems(); render(); toast("Desfeito");
          } catch (err) { toast(err.message, true); }
        } });
      } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
    };
  });
}

/* ================= início ================= */
async function start() {
  $("#login").hidden = true; $("#app").hidden = false;
  const pref = store.get(PREF_KEY); if (pref) Object.assign(S, pref);
  const c = await kv.get("items");
  if (c) { S.items = new Map(c.items.map((x) => [x.id, x])); S.readAt = c.readAt; }
  const sh = await kv.get("shelves"); if (sh) S.shelves = sh.map;
  sync(true);
  go(S.view);
}
(function boot() {
  const linkKey = keyFromLink();
  if (linkKey) store.set(PIN_KEY, linkKey);
  if (!store.get(PIN_KEY)) { $("#login").hidden = false; return; }
  start();
})();
setInterval(syncLabel, 30000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !store.get(PIN_KEY)) return;
  if (!S.readAt || Date.now() - new Date(S.readAt) > 120000) sync(true);
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

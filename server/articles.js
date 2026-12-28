// Regras da Pauta sobre a base 📰 Articles, Newsletters & Social Media.
// O Notion é a fonte de tudo: status, nota, data de leitura, grifos e a "ideia principal" ficam lá.
//   Status: low / high (a ler), ongoing (lendo), done (lido) · Complete: data em que terminou
//   Grifos: blocos de citação sob o título "Grifos", no fim da página (nota logo abaixo, começando com "→ ")
import {
  DS_ARTICLES, DS_SHELVES, query, queryAll, getPage, updatePage, allChildren, appendBlocks, deleteBlock,
  read, plain, rt, P,
} from "./notion.js";

const err = (status, msg) => Object.assign(new Error(msg), { status });
const GRIFOS = "Grifos";
const LEITURA = "Minha leitura";
const PAGES_PER_CALL = 4;   // 400 artigos por chamada: o app pede a próxima parte até acabar

const LANG = { English: "en", Portuguese: "pt", Spanish: "es" };

// "1775 palavras", "1500", "12 min" → palavras
function words(lenght, pages) {
  const s = String(lenght || "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s.match(/\d+(\.\d+)?/)?.[0]);
  if (n) return /min/i.test(s) ? Math.round(n * 230) : Math.round(n);
  return pages ? Math.round(pages * 300) : null;
}

// a linha compacta que o app guarda no aparelho
function compact(pg) {
  const p = pg.properties, r = (k) => read(p[k]);
  const sum = r("Summary");
  return {
    id: pg.id.replace(/-/g, ""),
    t: r("Title") || "(sem título)",
    a: r("Author"),
    pf: (r("Platform") || [])[0] || null,
    ty: r("Type"),
    lg: LANG[r("Language")] || null,
    s: r("Status"),
    sc: r("Score"),
    w: words(r("Lenght"), r("Pages")),
    c: (r("Created time") || pg.created_time || "").slice(0, 10),
    pub: r("Publication"),
    done: r("Complete"),
    sh: r("Shelves") || [],
    sum: sum ? (sum.length > 240 ? sum.slice(0, 237).trimEnd() + "…" : sum) : null,
    u: r("Link"),
  };
}

// GET /items?cursor=&since=
//   sem since: tudo que ainda não foi lido (em partes de 400)
//   com since: só o que mudou desde então, inclusive o que virou "done" (o app tira da pilha)
export async function items({ cursor, since }) {
  const filter = since
    ? { timestamp: "last_edited_time", last_edited_time: { on_or_after: since } }
    : { property: "Status", status: { does_not_equal: "done" } };
  const readAt = new Date().toISOString();
  const out = [];
  let next = cursor || null, n = 0;
  do {
    const page = await query(DS_ARTICLES, {
      page_size: 100, filter, sorts: [{ timestamp: "created_time", direction: "descending" }],
      ...(next ? { start_cursor: next } : {}),
    });
    out.push(...page.results.map(compact));
    next = page.has_more ? page.next_cursor : null;
  } while (next && ++n < PAGES_PER_CALL);
  return { items: out, next, readAt };
}

// GET /read?since=AAAA-MM-DD&cursor= → o que foi lido desde então (tem data em Complete)
export async function readList({ since, cursor }) {
  if (!/^\d{4}-\d\d-\d\d$/.test(since || "")) throw err(400, "Falta a data.");
  const out = [];
  let next = cursor || null, n = 0;
  do {
    const page = await query(DS_ARTICLES, {
      page_size: 100, sorts: [{ property: "Complete", direction: "descending" }],
      filter: { and: [{ property: "Status", status: { equals: "done" } }, { property: "Complete", date: { on_or_after: since } }] },
      ...(next ? { start_cursor: next } : {}),
    });
    out.push(...page.results.map(compact));
    next = page.has_more ? page.next_cursor : null;
  } while (next && ++n < PAGES_PER_CALL);
  return { items: out, next };
}

// GET /shelves → { id: nome }
export async function shelves() {
  const rows = await queryAll(DS_SHELVES);
  const out = {};
  for (const r of rows) {
    const t = Object.values(r.properties).find((x) => x.type === "title");
    out[r.id.replace(/-/g, "")] = t ? plain(t.title) : "";
  }
  return out;
}

/* ---------- leitura ---------- */
const rich = (arr) => (arr || []).map((t) => {
  const a = t.annotations || {}, o = { x: t.plain_text };
  if (a.bold) o.b = 1; if (a.italic) o.i = 1; if (a.code) o.c = 1; if (a.strikethrough) o.s = 1;
  if (t.href) o.h = t.href;
  return o;
});
const KIND = {
  paragraph: "p", heading_1: "h1", heading_2: "h2", heading_3: "h3", bulleted_list_item: "li", numbered_list_item: "ol",
  quote: "q", callout: "q", to_do: "li", toggle: "p", code: "code",
};
function toBlock(b) {
  const v = b[b.type] || {};
  if (KIND[b.type]) return { id: b.id, k: KIND[b.type], r: rich(v.rich_text) };
  if (b.type === "divider") return { id: b.id, k: "hr" };
  if (b.type === "image") {
    const src = v.type === "external" ? v.external.url : v.file?.url;
    return src ? { id: b.id, k: "img", src, cap: plain(v.caption) } : null;
  }
  if (b.type === "bookmark" || b.type === "embed" || b.type === "video") {
    return v.url ? { id: b.id, k: "link", h: v.url } : null;
  }
  return null;
}
const textOf = (b) => (b.r || []).map((x) => x.x).join("");

// separa o corpo do artigo dos grifos e da "Minha leitura" que a própria Pauta escreveu no fim
function split(blocks) {
  const body = [], highlights = [];
  let zone = "body", idea = null, grifosHead = null;
  for (const b of blocks) {
    const isHead = /^h[123]$/.test(b.k);
    if (isHead && textOf(b) === GRIFOS) { zone = "grifos"; grifosHead = grifosHead || b.id; continue; }
    if (isHead && textOf(b) === LEITURA) { zone = "leitura"; continue; }
    if (zone === "body") { body.push(b); continue; }
    if (isHead) { zone = "body"; body.push(b); continue; }
    if (b.k === "q") { highlights.push({ ids: [b.id], text: textOf(b), note: null }); continue; }
    if (b.k === "p" && textOf(b).startsWith("→ ") && highlights.length) {
      const h = highlights[highlights.length - 1];
      h.note = textOf(b).slice(2); h.ids.push(b.id); continue;
    }
    if (zone === "leitura" && b.k === "p" && textOf(b)) idea = textOf(b);
  }
  return { body, highlights, idea, hasGrifos: !!grifosHead, grifosHead };
}

// GET /article?id=
export async function article({ id }) {
  if (!id) throw err(400, "Falta o id.");
  const [pg, raw] = await Promise.all([getPage(id), allChildren(id)]);
  const info = compact(pg);
  info.summary = read(pg.properties.Summary);
  info.notes = read(pg.properties.Notes);
  info.cover = pg.cover ? (pg.cover.type === "external" ? pg.cover.external.url : pg.cover.file?.url) : null;
  const blocks = raw.map(toBlock).filter(Boolean);
  return { ...info, ...split(blocks), readAt: new Date().toISOString() };
}

/* ---------- grifos ---------- */
// POST /highlight {id, text, note, hasGrifos}
export async function highlight({ id, text, note, hasGrifos }) {
  text = String(text || "").trim();
  if (!id || !text) throw err(400, "Nada para grifar.");
  const kids = [];
  if (!hasGrifos) kids.push({ type: "heading_2", heading_2: { rich_text: rt(GRIFOS) } });
  kids.push({ type: "quote", quote: { rich_text: rt(text) } });
  if (note && String(note).trim()) kids.push({ type: "paragraph", paragraph: { rich_text: rt("→ " + String(note).trim()) } });
  const res = await appendBlocks(id, kids);
  const made = res.results.map((b) => b.id);
  // devolve o título também, para o desfazer apagar tudo o que foi criado
  return { ids: hasGrifos ? made : made.slice(1), head: hasGrifos ? null : made[0], text, note: note || null };
}
// POST /unhighlight {ids:[...]}
export async function unhighlight({ ids }) {
  if (!Array.isArray(ids) || !ids.length) throw err(400, "Nada para apagar.");
  for (const b of ids) await deleteBlock(b);
  return { ok: true };
}

/* ---------- status ---------- */
const today = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // horário de Brasília

// POST /start {id}: abriu e começou a ler → "ongoing" (só se ainda estava na pilha)
export async function start({ id, from }) {
  if (!id) throw err(400, "Falta o id.");
  if (from === "ongoing" || from === "done") return { ok: true, s: from };
  await updatePage(id, { Status: P.status("ongoing") });
  return { ok: true, s: "ongoing" };
}

// POST /done {id, score, idea, date}: terminou (date: o dia em que leu, se a ação ficou guardada sem internet)
export async function done({ id, score, idea, date }) {
  if (!id) throw err(400, "Falta o id.");
  const day = /^\d{4}-\d\d-\d\d$/.test(date || "") ? date : today();
  const props = { Status: P.status("done"), Complete: P.date(day) };
  if (score) props.Score = P.select(score);
  await updatePage(id, props);
  let ids = [];
  if (idea && String(idea).trim()) {
    const res = await appendBlocks(id, [
      { type: "heading_2", heading_2: { rich_text: rt(LEITURA) } },
      { type: "paragraph", paragraph: { rich_text: rt(String(idea).trim()) } },
    ]);
    ids = res.results.map((b) => b.id);
  }
  return { ok: true, ids, date: day };
}

// POST /undo {id, s, sc, ids}: volta status e nota de antes e apaga o que /done escreveu
export async function undo({ id, s, sc, ids }) {
  if (!id) throw err(400, "Falta o id.");
  const props = { Status: P.status(s || "high"), Complete: P.date(null) };
  if (sc !== undefined) props.Score = P.select(sc || "TBD");
  await updatePage(id, props);
  for (const b of ids || []) await deleteBlock(b);
  return { ok: true };
}

// POST /status {id, s}: mudar a prioridade (high/low) ou tirar de "lendo"
export async function setStatus({ id, s }) {
  if (!id || !["low", "high", "ongoing"].includes(s)) throw err(400, "Status inválido.");
  await updatePage(id, { Status: P.status(s) });
  return { ok: true, s };
}

/* ---------- triagem ---------- */
// dispensar = done SEM data em Complete, com uma marca em Notes: sai da pilha sem contar como lido
const MARK = /\n?Dispensado na triagem em \d{4}-\d\d-\d\d/g;
const notesOf = (pg) => (pg.properties.Notes?.rich_text || []).map((t) => t.type === "text"
  ? { type: "text", text: { content: t.text.content.replace(MARK, ""), link: t.text.link }, annotations: t.annotations }
  : { type: t.type, [t.type]: t[t.type], annotations: t.annotations }).filter((t) => t.type !== "text" || t.text.content);

// POST /dismiss {id}
export async function dismiss({ id }) {
  if (!id) throw err(400, "Falta o id.");
  const notes = notesOf(await getPage(id));
  notes.push(...rt(`${notes.length ? "\n" : ""}Dispensado na triagem em ${today()}`));
  await updatePage(id, { Status: P.status("done"), Notes: { rich_text: notes } });
  return { ok: true };
}
// POST /undismiss {id, s}
export async function undismiss({ id, s }) {
  if (!id || !["low", "high", "ongoing"].includes(s)) throw err(400, "Status inválido.");
  await updatePage(id, { Status: P.status(s), Notes: { rich_text: notesOf(await getPage(id)) } });
  return { ok: true, s };
}

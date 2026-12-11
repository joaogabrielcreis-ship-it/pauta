// Cliente mínimo da API REST do Notion (sem SDK), igual ao do Safra.
// Versão 2025-09-03, que trabalha com data sources.

import { env } from "./env.js";
const API = "https://api.notion.com/v1";
const VERSION = "2025-09-03";

export const DS_ARTICLES = env("ARTICLES_DATA_SOURCE") || "26883326-ed3f-8062-835c-000b60d5febb";
export const DS_SHELVES = env("SHELVES_DATA_SOURCE") || "26883326-ed3f-80a0-99f5-000be342704f";

export class NotionError extends Error {
  constructor(status, body) {
    super((body && body.message) || `Notion respondeu ${status}`);
    this.status = status;
    this.code = body && body.code;
  }
}

const token = () => env("PAUTA_NOTION_TOKEN") || env("NOTION_TOKEN");

async function call(method, path, body, attempt = 0) {
  if (!token()) throw new NotionError(500, { message: "NOTION_TOKEN não configurado no servidor." });
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, "Notion-Version": VERSION, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  // limite de taxa do Notion (~3 req/s): espera e tenta de novo
  if ((res.status === 429 || res.status >= 502) && attempt < 3) {
    const wait = Number(res.headers.get("retry-after") || 1) * 1000;
    await new Promise((r) => setTimeout(r, wait + 300 * attempt));
    return call(method, path, body, attempt + 1);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new NotionError(res.status, json);
  return json;
}

export const hasToken = () => !!token();
export const query = (ds, body) => call("POST", `/data_sources/${ds}/query`, body);
export const getDataSource = (id) => call("GET", `/data_sources/${id}`);
export const getPage = (id) => call("GET", `/pages/${id}`);
export const updatePage = (id, properties) => call("PATCH", `/pages/${id}`, { properties });
export const deleteBlock = (id) => call("DELETE", `/blocks/${id}`);
export const appendBlocks = (id, children) => call("PATCH", `/blocks/${id}/children`, { children });

export async function queryAll(ds, extra = {}) {
  const out = [];
  let cursor;
  do {
    const page = await query(ds, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}), ...extra });
    out.push(...page.results);
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return out;
}

export async function allChildren(id) {
  const out = [];
  let cursor;
  do {
    const q = `?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`;
    const page = await call("GET", `/blocks/${id}/children${q}`);
    out.push(...page.results);
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return out;
}

/* ---------- construtores ---------- */
// rich_text tem limite de 2000 caracteres por pedaço
export const rt = (s) => {
  const t = String(s || ""), out = [];
  for (let i = 0; i < t.length; i += 2000) out.push({ type: "text", text: { content: t.slice(i, i + 2000) } });
  return out;
};
export const P = {
  select: (s) => ({ select: s ? { name: String(s) } : null }),
  status: (s) => ({ status: { name: s } }),
  date: (d) => ({ date: d ? { start: d } : null }),
};

/* ---------- leitores ---------- */
export const plain = (r) => (r || []).map((t) => t.plain_text).join("");
export function read(prop) {
  if (!prop) return null;
  switch (prop.type) {
    case "title": return plain(prop.title) || null;
    case "rich_text": return plain(prop.rich_text) || null;
    case "number": return prop.number;
    case "formula": return prop.formula ? prop.formula[prop.formula.type] ?? null : null;
    case "select": return prop.select ? prop.select.name : null;
    case "status": return prop.status ? prop.status.name : null;
    case "multi_select": return prop.multi_select.map((o) => o.name);
    case "date": return prop.date ? prop.date.start : null;
    case "relation": return prop.relation.map((r) => r.id.replace(/-/g, ""));
    case "url": return prop.url;
    case "created_time": return prop.created_time;
    default: return null;
  }
}

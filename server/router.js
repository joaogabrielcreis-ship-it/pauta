// Rotas do backend, iguais no servidor local (Node) e na função do Supabase (Deno).
//   GET  /health              público: diz se a senha e o Notion estão configurados
//   GET  /items?cursor&since  a pilha (compacta), em partes
//   GET  /read?since&cursor   o que foi lido (para os Números)
//   POST /dismiss {id} · /undismiss {id, s}   triagem
//   GET  /shelves             { id: nome } das Shelves
//   GET  /article?id          corpo do artigo + grifos + ideia principal
//   POST /highlight {id, text, note, hasGrifos} · /unhighlight {ids}
//   POST /start {id, from} · /done {id, score, idea} · /undo {id, s, sc, ids} · /status {id, s}
// Todas, menos /health, exigem o header x-pauta-pin com a senha do Pauta (PAUTA_PIN, ou o hash em pin.js).
import { env } from "./env.js";
import { NotionError, DS_ARTICLES, getDataSource, hasToken } from "./notion.js";
import * as A from "./articles.js";
import { PIN_HASH } from "./pin.js";

const PIN = () => env("PAUTA_PIN") || PIN_HASH;

async function sha256(s) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
}
const hex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
// comparação em tempo constante (sobre os hashes, que têm o mesmo tamanho)
async function pinOk(given) {
  if (!given) return false;
  const a = await sha256(given);
  const b = env("PAUTA_PIN") ? await sha256(env("PAUTA_PIN")) : hex(PIN_HASH);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const err = (status, msg) => Object.assign(new Error(msg), { status });

export async function handle({ method, path, pin, body, q = {} }) {
  try {
    if (path === "/health") {
      let notion = hasToken() ? "ok" : "sem token";
      if (hasToken()) {
        try { await getDataSource(DS_ARTICLES); }
        catch (e) { notion = e.status === 404 ? "sem acesso à base Articles" : e.status === 401 ? "token inválido" : "erro"; }
      }
      return { status: 200, body: { pin: !!PIN(), notion } };
    }
    if (!PIN()) throw err(500, "PAUTA_PIN não configurado no servidor.");
    if (!(await pinOk(pin))) throw err(401, "Senha incorreta.");

    const route = `${method} ${path}`;
    let out;
    if (route === "GET /items") out = await A.items(q);
    else if (route === "GET /read") out = await A.readList(q);
    else if (route === "GET /shelves") out = await A.shelves();
    else if (route === "GET /article") out = await A.article(q);
    else if (route === "POST /highlight") out = await A.highlight(body);
    else if (route === "POST /unhighlight") out = await A.unhighlight(body);
    else if (route === "POST /start") out = await A.start(body);
    else if (route === "POST /done") out = await A.done(body);
    else if (route === "POST /undo") out = await A.undo(body);
    else if (route === "POST /status") out = await A.setStatus(body);
    else if (route === "POST /dismiss") out = await A.dismiss(body);
    else if (route === "POST /undismiss") out = await A.undismiss(body);
    else throw err(404, "Rota inexistente.");
    return { status: 200, body: out };
  } catch (e) {
    if (e instanceof NotionError) {
      const msg = e.status === 404 || e.code === "object_not_found"
        ? "O Notion não encontrou a base ou o artigo. Confira se a integração foi conectada à base Articles."
        : e.status === 401 ? "Token do Notion inválido." : `Notion: ${e.message}`;
      return { status: 502, body: { error: msg } };
    }
    if (!e.status) console.error(e);
    return { status: e.status || 500, body: { error: e.message || "Erro inesperado" } };
  }
}

# Pauta — o que ler hoje

PWA (nome: Pauta) ligado à base **📰 Articles, Newsletters & Social Media** do Notion. Irmão do Fila (podcasts),
do Safra (vinhos) e do Grifo (livros): o Notion continua sendo a fonte de tudo, e o app lê e grava direto lá.
Os artigos entram pelo **Notion Clipper** (Safari) ou pela skill de salvar artigos; a Pauta é a parte de **ler**.

**O que faz**
- **Hoje**: você diz quanto tempo tem (5, 15, 30 min, 1 h+) e o clima (tanto faz, português, inglês, profundo);
  o app sugere 3 artigos, pesando prioridade (Status high/low) e frescor (newsletter envelhece em semanas,
  ensaio em meses). "Outra" troca a sugestão pelo resto do dia. "Do fundo da pilha" resgata uma prioridade antiga.
- **Continuar**: o que está em leitura (Status ongoing), com quanto já leu neste aparelho.
- **Leitor**: o texto que o Clipper transcreveu, em tela cheia, sem abrir link. Retoma de onde parou.
  Passou de 15% do texto, o artigo vira "ongoing" no Notion.
- **Grifar**: selecione um trecho → Grifar (ou Com nota). Vai para o fim da página no Notion, como citação sob
  o título "Grifos" (a nota fica logo abaixo, começando com "→ "). Tocar num grifo mostra, copia ou apaga.
- **Terminei**: nota (Score), "a ideia principal em uma linha" (vai para "Minha leitura" no fim da página),
  Status done e Complete com a data. Tem Desfazer.
- **Pilha**: busca e filtros (prioridade, idioma, tipo), ordem por recentes, curtos ou antigos.
- **Sem internet**: a pilha e os artigos sugeridos ficam no aparelho. Grifo, Terminei, prioridade e triagem feitos
  sem conexão ficam guardados ("por enviar") e sobem quando a internet volta, com a data em que foram feitos.
- **Triagem** (na Pilha): o que passou da validade (newsletter 45 dias, resto 1 ano; só Status low), um por vez.
  Dispensar = Status done **sem** data em Complete e com "Dispensado na triagem em …" em Notes: não conta como lido.
- **Números**: lidos na semana, no mês e em 12 meses, por mês, fonte e tema (só o que tem data em Complete).
- **Sua semana**: lidos, ideias e grifos da semana; aos domingos aparece no topo do Hoje.
- **Ouvir** (menu do artigo): lê em voz alta com a voz do próprio aparelho.

## Pastas
```
docs/                        o app (HTML/CSS/JS puro, sem build) — é o que o GitHub Pages publica
server/                      rotas e regras (Notion), usadas pelos dois lados
supabase/functions/pauta/    entrada da função do Supabase (sobe junto com os arquivos de server/)
dev-server.mjs               servidor local (npm run dev → http://localhost:5175)
```

## Backend
Função `pauta` no projeto Supabase `personal` (o mesmo do Fila e do Safra), `verify_jwt` desligado (a senha é
conferida na própria função). Segredos (Edge Functions → Secrets):
- `PAUTA_PIN` — opcional. Sem ela, vale a senha cujo hash está em `server/pin.js` (a senha em si fica só em `LINK.txt`, fora do git).
- `PAUTA_NOTION_TOKEN` — opcional; sem ele, usa o `NOTION_TOKEN` do Fila. A integração precisa estar conectada à
  base **Articles** (no Notion: base → `•••` → Conexões) e à base **Shelves**.

Conferir: `GET https://khevvlkznbewbktlmryt.supabase.co/functions/v1/pauta/health`

## Publicar o app
Repositório `pauta`, GitHub Pages publicando `docs/` da branch `main`:
https://joaogabrielcreis-ship-it.github.io/pauta/

Entrar sem digitar senha: `https://joaogabrielcreis-ship-it.github.io/pauta/#k=SUA_SENHA`, depois
Compartilhar → Adicionar à Tela de Início. Esse link *é* a senha: não compartilhe.

## Fora por enquanto
- Grifos dos artigos no banco do Grifo (busca por sentido cobrindo livros e artigos).
- Artigo em áudio no feed do Fila (exige um serviço de voz pago).
- "Onde parei" é por aparelho; não sincroniza.

# Bíblia — Planos de Leitura

Web app instalável (PWA) para ler a Bíblia com planos de leitura, com conta própria para cada pessoa.

## O que o app faz

**A ideia central é o caminho.** Uma faixa com os 66 livros da Bíblia, cada um com a largura do seu número de capítulos e colorido pelo tipo de livro (Lei, História, Poesia, Profetas, Evangelhos, Atos, Cartas e Apocalipse), mostra onde você está na história. A faixa aparece na entrada, no Hoje, em cada plano e na Bíblia.

A barra de navegação tem **Hoje · Bíblia · Ler · Grupos · Eu**. O botão **Ler**, no centro, abre direto a próxima leitura.

- **Hoje:**
  - a faixa com os capítulos já lidos;
  - a semana em bolinhas, com os dias seguidos e o seu recorde;
  - a leitura do dia, com as passagens e o tempo estimado;
  - o versículo do dia, com Amei, Imagem, Enviar ao grupo e Mais;
  - as últimas conversas dos seus grupos.
- **Bíblia:**
  - busca por palavras;
  - livros agrupados por tipo, com uma linha mostrando quanto você já leu de cada um;
  - capítulos lidos coloridos.

  No leitor, o capítulo abre com o número grande, como numa Bíblia impressa. Você toca em um ou vários versículos para marcar em 6 cores (como um marca-texto), anotar, enviar ao grupo, criar uma imagem ou copiar.
- **Planos:**
  - **12 temas em 7 dias**: Ansiedade, Amor, Cura, Esperança, Medo, Raiva, Tristeza, Perdão, Gratidão, Família, Fé e Sabedoria;
  - **15 planos da Bíblia**, inclusive o **cronológico**, cada um com uma mini-faixa mostrando que parte da Bíblia percorre.
- **Grupos:**
  - mural com respostas;
  - plano em grupo, com a trilha **Onde cada um está**, que mostra os membros posicionados no caminho;
  - Encorajar;
  - convite por código ou link;
  - moderação feita por quem criou o grupo.
- **Eu:**
  - **Diário**: um mapa do ano com os dias em que você abriu o app, mais as marcações, anotações e leituras em ordem de data;
  - **Marcos**: 15 conquistas do caminho;
  - **Ajustes**: aparência Dia, Noite ou Automático, letra, lembrete, uso offline e conta.
- Login com **Google** e notificações (comentários, encorajamentos e novos membros).

**Identidade visual**
- Cores: fundo linho `#F5F6F1`, texto em tinta `#1D2433`, ações em oliva `#5D6B2E`, links em lápis-lazúli `#2C4A86` e açafrão `#D99A1E` para a perseverança e as marcações. O modo Noite usa azul-noite.
- Fontes: **Literata** no texto e nos títulos, **IBM Plex Sans** nos botões e menus. As duas ficam dentro do app, em `public/fonts` (licença SIL OFL), e funcionam sem internet.

## Estrutura

```
public/                 site (o que o navegador baixa)
  index.html, css/, icons/, manifest.webmanifest, sw.js, privacidade.html
  js/app.js              rotas e login
  js/core.js             estado, API, utilidades
  js/plans.js            planos (Bíblia toda, cronológico, temas) e versículo do dia
  js/reader.js           leitor, destaques, anotações, imagem do versículo
  js/path.js             a faixa dos 66 livros (o caminho)
  js/views-*.js          telas (Hoje, Planos, Bíblia, Grupos, Eu)
  fonts/                 Literata e IBM Plex Sans (SIL OFL)
  data/                 texto bíblico (Bíblia Livre) + índice dos livros
src/worker.js           entrada do Worker: /api/* vai para a API, o resto é o site
src/api.js              API (login Google, planos, marcações, grupos, notificações)
schema.sql              tabelas do banco D1 (banco novo)
migrations/             atualizações para um banco que já existe
wrangler.toml           configuração do Cloudflare Worker (site, banco D1 e ID do Google)
.dev.vars               liga o "modo de teste" só no seu computador
```

---

## Atalhos (opcional)

Com `npm install` feito na pasta, dá para usar:
`npm run db:create` (cria o banco), `npm run db:init` (cria as tabelas), `npm run dev` (testa no computador).

## Passo 1 — Criar o login do Google (uma vez)

1. Acesse https://console.cloud.google.com e crie um projeto (por exemplo, "Biblia Planos").
2. Vá em **APIs e serviços → Tela de permissão OAuth** e configure:
   - Tipo de usuário: **Externo**.
   - Nome do app, e-mail de suporte e o link da política de privacidade: `https://SEU-SITE/privacidade.html`.
   - Escopos: os padrões são suficientes (email, profile, openid).
   - Depois, clique em **Publicar app**. Com esses escopos básicos, o Google não exige verificação.
3. Vá em **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**.
   - Em **Origens JavaScript autorizadas**, coloque:
     - `https://biblia-planos.SEU-USUARIO.workers.dev` (o endereço que o Cloudflare mostrar)
     - o seu domínio, se tiver um (ex.: `https://biblia.seudominio.com.br`)
     - `http://localhost:8788` (para testar no computador)
   - Copie o **ID do cliente**. Ele termina em `.apps.googleusercontent.com`.

## Passo 2 — Criar o banco no Cloudflare (uma vez)

No terminal, dentro da pasta do projeto:

```bash
npm install -g wrangler
wrangler login
wrangler d1 create biblia
```

O comando mostra um `database_id`. Agora abra o `wrangler.toml` e:
- cole o `database_id` no lugar dos zeros;
- cole o ID do cliente do Google em `GOOGLE_CLIENT_ID`.

Depois crie as tabelas:

```bash
wrangler d1 execute biblia --remote --file=schema.sql
```

> Se você **já tinha criado o banco** com a versão anterior, rode também:
> `wrangler d1 execute biblia --remote --file=migrations/0002_destaques_e_atividade.sql`

## Passo 3 — Publicar (Cloudflare Workers)

1. Envie a pasta para o GitHub. Este repositório já está pronto.
2. No Cloudflare, vá em **Workers & Pages → Create → Import a repository** e escolha o repositório.
   - Build command: *(vazio)*
   - Deploy command: `npx wrangler deploy` (é o padrão)
3. A cada push no `main`, o Cloudflare publica sozinho. O `wrangler.toml` já liga o site (`public/`), o banco (`DB`) e o `GOOGLE_CLIENT_ID`.

> O deploy **só funciona depois do Passo 2**, com o `database_id` real no `wrangler.toml`. Com os zeros, o Cloudflare não encontra o banco.

> **Importante:** nunca crie a variável `DEV_LOGIN` no Cloudflare. Ela permite entrar sem Google e existe só para testes no computador.

Sempre que publicar uma versão nova, mude `VERSION` em `public/sw.js` para os celulares receberem a atualização.

## Testar no computador

```bash
wrangler d1 execute biblia --local --file=schema.sql
wrangler dev --port 8788
```

Abra http://localhost:8788. Como o `.dev.vars` liga o **modo de teste**, aparece um campo para entrar só com um nome. Use dois navegadores (ou uma janela anônima) para testar com duas pessoas.

## Antes de abrir para o público

- Troque o e-mail de contato em `public/privacidade.html`.
- Use o mesmo endereço do site no Google (Passo 1) e no Cloudflare.
- O plano gratuito do Cloudflare D1 aguenta bastante uso para um app desse tamanho.

## Mudanças comuns

- **Planos:** edite `CATALOG` em `public/js/plans.js`. Os temas ficam em `TOPICS`, a ordem cronológica em `CHRONO` e a lista do versículo do dia em `VOTD`, todos no mesmo arquivo.
- **Mensagens de encorajamento:** edite `ENCOURAGE` em `functions/api/[[path]].js`.
- **Limites:** uma pessoa pode criar até 20 comunidades. Uma publicação tem até 3.000 caracteres, um comentário até 1.000 e uma anotação até 5.000. Para mudar, edite `functions/api/[[path]].js`.

## Texto bíblico

Todas as Escrituras citadas são da **Bíblia Livre (BLIVRE)**, Copyright © Diego Santos, Mario Sérgio e Marco Teles, https://sites.google.com/site/biblialivre/ (fevereiro de 2018). Licença Creative Commons Atribuição 3.0 Brasil (http://creativecommons.org/licenses/by/3.0/br/). Reprodução permitida.

O app usa a edição Textus Receptus, sem as notas de rodapé. O texto foi convertido a partir de https://github.com/blivre/biblialivre e passou por quatro correções de defeitos do arquivo-fonte:

- **Mc 5:19:** o versículo estava junto do 5:18 e foi separado.
- **Lc 7:28:** um trecho que faltava foi completado com o texto da própria Bíblia Livre.
- **Sl 144:14:** uma nota de rodapé estava misturada ao versículo e foi retirada.
- **At 28:29:** o versículo não existe no arquivo-fonte, e o app mostra um aviso no lugar dele.

A licença completa está em `public/data/LICENCA-BIBLIA-LIVRE.md`.

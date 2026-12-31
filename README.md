# Bíblia — Planos de Leitura

Web app instalável (PWA) para ler a Bíblia com planos de leitura, com conta própria para cada pessoa.

## O que o app faz

**A ideia central é o caminho.** Uma faixa com os 66 livros da Bíblia, cada um com a largura do seu número de capítulos e colorido pelo tipo de livro (Lei, História, Poesia, Profetas, Evangelhos, Atos, Cartas e Apocalipse), mostra onde você está na história. A faixa aparece na entrada, no Hoje, em cada plano e na Bíblia.

A barra de navegação tem **Hoje · Bíblia · Ler · Grupos · Eu**. O botão **Ler**, no centro, abre direto a próxima leitura.

- **Hoje:**
  - o céu do topo muda com a hora do dia (`js/inicio/ceu.js`);
  - a leitura vem primeiro: passagem, tempo e um botão, que volta ao versículo onde a pessoa parou. Se ela se atrasou no plano do grupo, também dá para ler a de hoje;
  - semana, versículo do dia (Amei, Grupo, Imagem e Mais), outros planos, o que acontece em cada grupo, uma marca ou anotação antiga e o caminho;
  - quem ainda não tem plano escolhe entre três começos.
- **Bíblia:**
  - busca que entende referências (“jo 3 16”, “1co13”), nomes de livros, palavras e frases entre aspas, com filtro por testamento e por livro. As buscas recentes ficam só no aparelho;
  - estante com os 66 livros (ou lista com resumo): a cor é o tipo do livro, a largura segue o número de capítulos e a fita dourada mostra quanto já foi lido;
  - página de cada livro com autor, época, resumo, capítulos para começar e os que têm mapa. Os textos estão em `js/biblia/livros.js`;
  - títulos dos trechos (“O filho pródigo”) no leitor, na página do livro e na busca, escritos para este app em `data/titulos.json`. Dá para esconder em **Aa**;
  - na busca, “Os mais lembrados” usa `data/peso.txt`: quantas ligações cada versículo recebe no OpenBible.info (CC BY 4.0);
  - passagens por assunto, tiradas de `TOPICS`;
  - capítulos lidos coloridos.

  No leitor, o capítulo abre com o número grande, como numa Bíblia impressa. Você toca em um ou vários versículos para marcar em 6 cores (como um marca-texto), anotar, enviar ao grupo, criar uma imagem ou copiar.
  **Painel de leitura:** fundo (Linho, Sépia, Noite, Preto ou automático), tamanho, espaço entre linhas, letra, números e um versículo por linha, com amostra na hora; tempo que falta; ponto onde parou; **Ouvir**, com a voz do próprio aparelho; conversas do grupo marcadas no versículo; e **Textos ligados**, com outras passagens sobre o mesmo assunto.
- **Conta:** ao criar a conta, a pessoa aceita a política de privacidade e recebe um código de 12 letras e números para recuperar a senha (vale uma vez; o banco guarda só o resumo). Em **Eu → Ajustes → Meus dados** ela vê, baixa e exclui tudo. Se a política mudar de forma importante, troque `CONSENT` em `src/api.js` e todos aceitam de novo.
- **Encontros do grupo:** quem lidera marca a data e monta o roteiro; o grupo responde “Vou” ou “Não vou”. **Conduzir** mostra uma parte por tela, com o texto bíblico, sem deixar a tela apagar. A presença só aparece para quem lidera.
- **Passar a liderança:** no menu do grupo. Vale quando a outra pessoa aceita. Os pedidos de oração reservados antigos não passam para a nova liderança.
- **Memorizar:** ler, completar as palavras que somem e dizer de cor. O versículo volta em 1, 3, 7, 14, 30 e 60 dias, até 5 por dia.
- **Seu ano na Palavra:** aparece no Hoje de 10 de dezembro a 31 de janeiro (endereço `#/ano` no resto do ano).
- **Sem internet:** a leitura marcada fica guardada no aparelho e segue para o servidor quando a conexão volta.
- **Planos:**
  - **12 temas em 7 dias**: Ansiedade, Amor, Cura, Esperança, Medo, Raiva, Tristeza, Perdão, Gratidão, Família, Fé e Sabedoria;
  - **15 planos da Bíblia**, inclusive o **cronológico**, cada um com uma mini-faixa mostrando que parte da Bíblia percorre.
- **Grupos:**
  - capa com a cor do grupo e a linha do caminho, preenchida até o dia de hoje do plano;
  - **Mural:** a leitura de hoje e quem já leu, o aviso fixado e as publicações por dia. Há quatro tipos: palavra, versículo, pedido de oração e aviso (só quem criou o grupo publica avisos). O que a pessoa começou a escrever fica guardado no aparelho;
  - **Oração:** o grupo marca “Vou orar”, quem pediu fica sabendo e depois pode contar como Deus respondeu. **Orar agora** mostra um pedido de cada vez. Um pedido pode ser reservado (só quem criou o grupo vê; a regra é aplicada no servidor);
  - **Leitura:** o texto do dia, a conversa do dia com uma pergunta, a semana de cada pessoa em ordem alfabética (sem ranking) e as próximas leituras;
  - **Notas:** cartões com o tipo, os versículos, as tarefas e quem editou, e modelos de estudo, esboço, lista de oração e encontro;
  - convite por código ou link;
  - moderação feita por quem criou o grupo.
- **Reações no mural:** cada publicação do grupo aceita uma reação com emoji por pessoa (🙏 ❤️ 🙌 🔥 e mais 12). Toque numa reação para dar a mesma, toque de novo para tirar, ou use o botão de carinha (ou segure o dedo na publicação) para escolher outra e ver quem reagiu. O autor recebe um aviso em Notificações.
- **Notas (como as do iPhone):** a primeira linha vira o título, e o texto salva sozinho enquanto você escreve. Os versículos entram recolhidos (por exemplo, "Lucas 5:1–3") e abrem o texto quando você toca. Para colocar um versículo, use **Versículo** dentro da nota, ou selecione o versículo na leitura e toque em **Nota**.
  - **Pessoais**, em **Eu → Notas**.
  - **Do grupo**, na aba **Notas** do grupo: todos os membros veem e editam. Se duas pessoas editam ao mesmo tempo, o app avisa e pergunta qual versão manter. Quem criou a nota, ou quem criou o grupo, pode apagá-la.
  - **Formatação:** o botão **Aa** abre Título, Subtítulo, Cabeçalho, Corpo e Citação; negrito, itálico, sublinhado e tachado; listas com marcadores, numeradas e de tarefas (toque na bolinha para marcar como feita); 8 cores de texto, 4 cores de marca-texto e linha divisória. A barra fica logo acima do teclado, com desfazer e refazer. O texto é guardado como HTML simples, e o servidor só aceita essa lista de formatos (o resto é descartado).
  - Uma nota que ficou vazia é descartada sozinha. Pelo menu ⋯ dá para copiar a nota com os versículos escritos por extenso.
- **Eu:**
  - **Diário**: um mapa do ano com os dias em que você abriu o app, mais as marcações, anotações e leituras em ordem de data;
  - **Marcos**: 15 conquistas do caminho;
  - **Ajustes**: aparência Dia, Noite ou Automático, letra, notificações no celular, uso offline e conta.
- **Login com e-mail e senha.** A senha é guardada criptografada (PBKDF2-SHA256), e o login fica bloqueado por 15 minutos depois de 8 tentativas erradas. Em Ajustes você troca o nome e a senha; trocar a senha desconecta os outros aparelhos.
- **Notificações no celular** (veja a seção abaixo): lembrete da leitura, versículo do dia, insistência à noite e tudo o que acontece nos grupos.
- **Esqueci a senha:** a pessoa usa o código que guardou ao criar a conta. Quem perdeu a senha e o código não tem como voltar: ninguém, nem o líder, troca a senha de outra pessoa.

**Identidade visual**
- Cores: fundo linho `#F5F6F1`, texto em tinta `#1D2433`, ações em oliva `#5D6B2E`, links em lápis-lazúli `#2C4A86` e açafrão `#D99A1E` para a perseverança e as marcações. O modo Noite usa azul-noite.
- Fontes: **Literata** no texto e nos títulos, **IBM Plex Sans** nos botões e menus. As duas ficam dentro do app, em `public/fonts` (licença SIL OFL), e funcionam sem internet.

## Estudos ilustrados

Ficam em **Planos → Estudos ilustrados** e também podem ser o plano de um grupo. Textos, divisão das leituras e desenhos foram feitos para este app.

- **Os sinais de Jesus:** 35 milagres em 35 dias, em nove partes. Cada dia tem uma cena que muda ao toque (antes e depois do milagre), o cenário da época, a passagem, três pontos para reparar, um passo para o dia, uma pergunta que abre uma nota e uma oração.
- **Um ano na Palavra:** a Bíblia toda em 365 dias (de 6 a 16 minutos), com uma reflexão por dia, 52 semanas com tema e ilustração e uma pergunta no fim de cada semana. Traz também o quadro **Conheça a sua Bíblia**.
- Os dois têm compromisso para assinar (fica só no aparelho) e certificado em imagem no fim.

Para editar: os textos ficam em `public/js/estudos/sinais.js` e `ano.js`, os desenhos em `cenas.js` e as telas em `estudo.js`. As leituras de cada dia ficam em `public/js/plans.js` (`SINAIS` e `ANO`). Não mude a ordem das leituras depois de publicado: o progresso das pessoas é guardado pelo número do dia.

## Mapa da época

Em todo capítulo que cita lugares há um cartão com a prévia do mapa logo abaixo do título e o botão **Mapa** na barra do topo (na Bíblia e nos planos). Nos planos, um botão acompanha a leitura. O mapa mostra os lugares com o nome usado no texto, o caminho percorrido e quem o percorreu. **Percorrer passo a passo** anima o trajeto, com o que aconteceu, o versículo e o grau de certeza de cada parada. Funciona sem internet.

- **Certeza:** ponto cheio é local conhecido; com contorno, provável; vazado com "?", discutido entre estudiosos (as outras propostas aparecem em cinza); mancha é região. A ordem das paradas vem do texto, e o traçado entre elas é aproximado. O litoral e os rios são os atuais.
- **Dados** (`public/data/mapa/`): `base.json` (terra, lagos e rios), `lugares.json` (lugares e capítulos em que aparecem) e `jornadas.json` (caminhos e paradas). São baixados depois do texto, na primeira prévia, e ficam guardados para uso sem internet.
- **Código** (`public/js/mapa/`): `mapa.js` (botão, cartão e abertura), `previa.js` (desenho do cartão), `indice.js` (capítulos com mapa, gerado a partir dos dados), `dados.js` (monta lugares e caminhos), `geo.js` (projeção e desenho da base) e `tela.js` (gestos, rótulos e painel). Estilo em `public/css/mapa.css`. Se os dados mudarem, gere o `indice.js` de novo.
- **Licenças:** lugares de [OpenBible.info, Bible Geocoding Data](https://www.openbible.info/geo/) (CC BY 4.0), com nomes por Christian Pure, bible-places (CC BY 4.0), adaptados. Litoral, lagos e rios de [Natural Earth](https://www.naturalearthdata.com/) (domínio público). Texto e ordem das paradas: Bíblia Livre. Rotas, explicações e desenho feitos para este app. Os créditos também aparecem no mapa, em **Legenda**.

## Notificações no celular

O app chama a pessoa todos os dias, mesmo fechado. Ela liga as notificações pelo cartão **Quer um lembrete para ler?** (na tela Hoje) ou em **Eu → Ajustes → Notificações no celular**.

**Lembretes (no fuso horário da pessoa, no máximo uma vez por dia cada):**
- **Hora da leitura**, no horário escolhido (padrão 7h), com o trecho do dia: "Dia 12 de Bíblia em 1 ano: Gênesis 34–36 (15 min)". Só chega se a leitura do dia ainda não foi feita. Depois de 2 dias ou mais sem ler, vira **Sentimos sua falta 🙏**.
- **Versículo do dia**, ao meio-dia, com o texto.
- **Ainda dá tempo 🌙**, às 20h30, se a leitura do dia ainda não foi feita, lembrando a sequência de dias.

**Atividade dos grupos (para os outros membros):** publicação no mural, comentário, nota do grupo criada ou editada (no máximo um aviso a cada 30 minutos por nota), quem entrou no grupo e quem já fez a leitura do dia no plano do grupo ("Nathan já fez a leitura do dia 12. E você?").

**Sempre chegam (diretos para a pessoa):** **Chamar para ler** (na lista de pessoas ou na semana do grupo), reações e comentários nas publicações dela.

Cada pessoa escolhe em Ajustes o horário do lembrete e liga ou desliga cada tipo. O ícone do app mostra o número de avisos não lidos.

**Como funciona por dentro (sem serviço pago e sem configurar nada):**
- Usa Web Push, o padrão dos navegadores. As chaves (VAPID) são criadas sozinhas no primeiro uso e guardadas no banco. Cada mensagem é criptografada para o aparelho.
- O `wrangler.toml` liga um agendamento que roda a cada minuto (`[triggers] crons`). Ele manda os lembretes que venceram e esvazia a fila de envio (`push_queue`). Parte das notificações sai na hora, o resto em até 1 minuto. Isso respeita os limites do plano grátis do Cloudflare.
- No iPhone, as notificações só funcionam no app instalado na Tela de Início, com iOS 16.4 ou mais novo. No Android funcionam no Chrome e no app instalado.
- Código: `src/push.js` (envio), `src/reminders.js` (lembretes), `public/js/push.js` (ativar no aparelho) e `public/sw.js` (mostrar a notificação e abrir a tela certa ao tocar).

## Celular pelo app, computador pelo site

**No celular e no tablet**, quem abre o endereço pelo navegador **não usa o app no site**: vê a tela **Instale o app Bíblia**, com as instruções do próprio aparelho.
- **iPhone e iPad:** Compartilhar → Adicionar à Tela de Início. Se o link foi aberto dentro do WhatsApp ou do Instagram, a tela pede para abrir no Safari antes.
- **Android:** o botão **Instalar o app** (no Chrome), ou os passos pelo menu do Chrome, do Samsung Internet ou do Firefox. Se o link foi aberto dentro de outro app, a tela pede para abrir no Chrome antes.

Se a pessoa chegou por um **convite de grupo**, a tela mostra o código para ela usar depois de instalar.

**No computador**, o app abre direto no site, com uma versão para tela grande:
- a navegação fica na lateral esquerda, com o botão **Ler** em destaque;
- o conteúdo fica mais largo, mas o texto da Bíblia mantém uma largura boa de ler;
- as janelas (marcar versículo, reações, escolher plano) abrem no centro da tela;
- as notificações também funcionam no navegador do computador (Chrome, Edge, Firefox e Safari);
- **Usar no celular**, no pé da lateral, mostra um QR code para abrir o app no celular.

A regra fica em `shouldGate()`, em `public/js/install.js`. A prévia da tela de instalação abre pelo endereço `#/instalar` (em **Eu → Ajustes → Como instalar em outro aparelho**). Nos testes no computador (`localhost`), o app abre normalmente.

## Estrutura

```
public/                 site (o que o navegador baixa)
  index.html, css/, icons/, manifest.webmanifest, sw.js, privacidade.html
  js/app.js              rotas e login
  js/core.js             estado, API, utilidades
  js/plans.js            planos (Bíblia toda, cronológico, temas) e versículo do dia
  js/reader.js           leitor, destaques, anotações, imagem do versículo
  js/arrasto.js          arrastar para o lado muda de capítulo na Bíblia
  js/path.js             a faixa dos 66 livros (o caminho)
  js/inicio/             o céu da tela inicial
  js/biblia/             busca, estante, títulos dos trechos e apresentação dos livros
  js/conta.js            entrada, código de recuperação, consentimento e meus dados
  js/memoria.js          memorizar versículos
  js/ano.js              seu ano na Palavra
  js/grupo/              mural, oração, notas do grupo e perguntas do dia
  js/leitura/            painel do texto, ouvir, progresso, conversas no versículo e fim do dia
  data/ref/              ligações entre versículos: OpenBible.info (CC BY 4.0), as 8 mais votadas de cada versículo
  js/notes.js            notas pessoais e do grupo (editor, versículos recolhidos)
  js/estudos/            estudos ilustrados (textos, cenas e telas)
  js/mapa/               mapa da época (botão, dados, desenho e tela)
  js/push.js             ativar as notificações neste aparelho
  js/views-*.js          telas (Hoje, Planos, Bíblia, Grupos, Eu)
  fonts/                 Literata e IBM Plex Sans (SIL OFL)
  data/                 texto bíblico (Bíblia Livre), índice dos livros e dados do mapa
src/worker.js           entrada do Worker: /api/* vai para a API, o resto é o site
src/api.js              API (login com e-mail e senha, planos, marcações, grupos, notificações)
src/push.js             envio das notificações no celular (Web Push, chaves, fila)
src/reminders.js        lembretes agendados (leitura, versículo do dia, noite)
schema.sql              tabelas do banco D1 (banco novo)
migrations/             atualizações para um banco que já existe
wrangler.toml           configuração do Cloudflare Worker (site e banco D1)
```

---

## Atalhos (opcional)

Com `npm install` feito na pasta, dá para usar:
`npm run dev` (testa no computador) e `npm run deploy` (publica direto do terminal).

## Publicar (Cloudflare Workers)

1. Envie a pasta para o GitHub. Este repositório já está pronto.
2. No Cloudflare, vá em **Workers & Pages → Create → Import a repository** e escolha o repositório.
   - Build command: *(vazio)*
   - Deploy command: `npx wrangler deploy` (é o padrão)
3. A cada push no `main`, o Cloudflare publica sozinho. O `wrangler.toml` já liga o site (`public/`) e o banco (`DB`).

O banco de dados não precisa de passo manual: no primeiro deploy, o Cloudflare cria o banco D1 `biblia` sozinho, e o próprio app cria e atualiza as tabelas (veja `src/schema.js`).

Sempre que publicar uma versão nova, mude `VERSION` em `public/sw.js` para os celulares receberem a atualização. Se corrigir o texto de algum livro da Bíblia, aumente também o número em `DATA`.

Com internet lenta, o app abre com a cópia guardada no aparelho e se atualiza por trás. Leituras marcadas e notas escritas sem internet ficam no aparelho e são enviadas quando a conexão volta.

## Testar no computador

```bash
npx wrangler dev --port 8788
```

Abra http://localhost:8788 e crie uma conta. Para testar com duas pessoas, use dois navegadores ou uma janela anônima.

## Antes de abrir para o público

- Troque o e-mail de contato em `public/privacidade.html`.
- O plano gratuito do Cloudflare D1 aguenta bastante uso para um app desse tamanho.

## Mudanças comuns

- **Planos:** edite `CATALOG` em `public/js/plans.js`. Os temas ficam em `TOPICS`, a ordem cronológica em `CHRONO` e a lista do versículo do dia em `VOTD`, todos no mesmo arquivo.
- **Mensagens de encorajamento:** edite `ENCOURAGE` em `src/api.js`.
- **Limites:** uma pessoa pode criar até 20 comunidades. Uma publicação tem até 3.000 caracteres, um comentário até 1.000 e uma anotação até 5.000. Para mudar, edite `src/api.js`.

## Texto bíblico

Todas as Escrituras citadas são da **Bíblia Livre (BLIVRE)**, Copyright © Diego Santos, Mario Sérgio e Marco Teles, https://sites.google.com/site/biblialivre/ (fevereiro de 2018). Licença Creative Commons Atribuição 3.0 Brasil (http://creativecommons.org/licenses/by/3.0/br/). Reprodução permitida.

O app usa a edição Textus Receptus, sem as notas de rodapé. O texto foi convertido a partir de https://github.com/blivre/biblialivre e passou por uma limpeza automática (71 espaços antes de hífen, como “disse -lhe”; 165 espaços que faltavam depois da pontuação; 50 palavras repetidas por engano, como “eis que que”) e por nove correções de defeitos do arquivo-fonte:

- **Mc 5:19:** o versículo estava junto do 5:18 e foi separado.
- **Lc 7:28:** um trecho que faltava foi completado com o texto da própria Bíblia Livre.
- **Lc 9:56:** saiu um pedaço de nota que tinha ficado dentro do versículo (“salvá-las.” no início do versículo).
- **Mc 14:70, Lc 21:1, Rm 5:1 e Rm 16:20:** saíram sobras de notas e sinais do arquivo-fonte, sem mudar a tradução.
- **Sl 144:14:** uma nota de rodapé estava misturada ao versículo e foi retirada.
- **At 28:29:** o versículo não existe no arquivo-fonte, e o app mostra um aviso no lugar dele.

A licença completa está em `public/data/LICENCA-BIBLIA-LIVRE.md`.

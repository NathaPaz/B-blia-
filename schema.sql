-- Banco de dados D1 do app Bíblia — Planos de Leitura
-- Aplicar:  npx wrangler d1 execute biblia --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  google_sub  TEXT UNIQUE,              -- não usado (login antigo com Google)
  email       TEXT,
  name        TEXT NOT NULL,
  picture     TEXT,
  password_hash TEXT,                   -- pbkdf2$iterações$sal$hash
  created_at  INTEGER NOT NULL,
  recovery_hash   TEXT,                 -- resumo do código de recuperação (vale uma vez)
  consent_at      INTEGER,              -- quando aceitou a política de privacidade
  consent_version TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Tentativas de login erradas (trava depois de várias seguidas)
CREATE TABLE IF NOT EXISTS login_attempts (
  key  TEXT NOT NULL,
  at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempts ON login_attempts(key, at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Planos de leitura de cada pessoa (community_id preenchido = plano em grupo)
CREATE TABLE IF NOT EXISTS plans (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  kind          TEXT NOT NULL,
  days          INTEGER NOT NULL,
  start         TEXT NOT NULL,          -- AAAA-MM-DD
  name          TEXT NOT NULL DEFAULT '',
  community_id  TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plans_user ON plans(user_id);
CREATE INDEX IF NOT EXISTS idx_plans_community ON plans(community_id);

CREATE TABLE IF NOT EXISTS plan_days (
  plan_id  TEXT NOT NULL,
  day      INTEGER NOT NULL,
  done_at  INTEGER NOT NULL,
  PRIMARY KEY (plan_id, day)
);

-- Versículos salvos
CREATE TABLE IF NOT EXISTS saved_verses (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  book        TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  verse       INTEGER NOT NULL,
  color       TEXT NOT NULL DEFAULT 'yellow',
  created_at  INTEGER NOT NULL,
  UNIQUE (user_id, book, chapter, verse)
);

-- Anotações (presas a um versículo)
CREATE TABLE IF NOT EXISTS notes (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  book        TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  verse       INTEGER NOT NULL,
  verse_to    INTEGER,
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id);

-- Comunidades
CREATE TABLE IF NOT EXISTS communities (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  invite_code  TEXT UNIQUE NOT NULL,
  owner_id     TEXT NOT NULL,
  plan_kind    TEXT,
  plan_days    INTEGER,
  plan_start   TEXT,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  community_id  TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'member',  -- owner | member
  joined_at     INTEGER NOT NULL,
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id);

-- Mural
CREATE TABLE IF NOT EXISTS posts (
  id            TEXT PRIMARY KEY,
  community_id  TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  text          TEXT NOT NULL DEFAULT '',
  verse_book    TEXT,
  verse_chapter INTEGER,
  verse_from    INTEGER,
  verse_to      INTEGER,
  verse_text    TEXT,
  created_at    INTEGER NOT NULL,
  type          TEXT NOT NULL DEFAULT 'palavra', -- palavra, versiculo, oracao, aviso, leitura
  verse_list    TEXT,               -- "1,5" quando há versículos pulados
  plan_day      INTEGER,            -- conversa da leitura: dia do plano (começa em 0)
  private       INTEGER NOT NULL DEFAULT 0, -- pedido que só quem criou o grupo vê
  pinned_at     INTEGER,
  answered_at   INTEGER,            -- pedido de oração respondido
  answer        TEXT
);
CREATE INDEX IF NOT EXISTS idx_posts_community ON posts(community_id, created_at);
CREATE INDEX IF NOT EXISTS idx_posts_verse ON posts(verse_book, verse_chapter);

-- Quem está orando por um pedido
CREATE TABLE IF NOT EXISTS prayers (
  post_id    TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);

-- reações com emoji no mural (uma por pessoa em cada publicação)
CREATE TABLE IF NOT EXISTS reactions (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

-- Dias em que a pessoa abriu o app (perseverança)
CREATE TABLE IF NOT EXISTS activity_days (
  user_id  TEXT NOT NULL,
  day      TEXT NOT NULL,   -- AAAA-MM-DD no fuso do aparelho
  PRIMARY KEY (user_id, day)
);

-- Curtidas do versículo do dia
CREATE TABLE IF NOT EXISTS votd_likes (
  day      TEXT NOT NULL,
  user_id  TEXT NOT NULL,
  PRIMARY KEY (day, user_id)
);

-- Notificações (comentários, encorajamentos, novos membros)
CREATE TABLE IF NOT EXISTS notifications (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,     -- quem recebe
  actor_id      TEXT NOT NULL,     -- quem fez
  type          TEXT NOT NULL,     -- comment | encourage | join
  community_id  TEXT,
  post_id       TEXT,
  text          TEXT,
  created_at    INTEGER NOT NULL,
  read_at       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notif_actor ON notifications(actor_id, type);

-- Notas (estilo bloco de notas): pessoais (community_id nulo) ou do grupo (todos os membros editam)
-- body: texto simples; versículos ficam como [[v:LUK.5.1-3]]
CREATE TABLE IF NOT EXISTS docs (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL,      -- quem criou
  community_id  TEXT,
  title         TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  updated_by    TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT '', -- estudo, esboco, oracao, encontro ou vazio
  pinned_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_docs_owner ON docs(owner_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_docs_community ON docs(community_id, updated_at);

-- notificações no celular (Web Push): chaves, aparelhos inscritos, preferências, fila e registro dos lembretes
CREATE TABLE IF NOT EXISTS app_keys ( name TEXT PRIMARY KEY, value TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS push_subs ( endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL, last_ok INTEGER );
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs(user_id);
CREATE TABLE IF NOT EXISTS user_settings ( user_id TEXT PRIMARY KEY, tz TEXT NOT NULL DEFAULT 'America/Sao_Paulo', reminder TEXT NOT NULL DEFAULT '07:00', remind_read INTEGER NOT NULL DEFAULT 1, remind_votd INTEGER NOT NULL DEFAULT 1, remind_evening INTEGER NOT NULL DEFAULT 1, group_activity INTEGER NOT NULL DEFAULT 1, active_plan TEXT, updated_at INTEGER NOT NULL );
CREATE TABLE IF NOT EXISTS push_queue ( id TEXT PRIMARY KEY, user_id TEXT NOT NULL, tag TEXT, payload TEXT NOT NULL, created_at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0 );
CREATE INDEX IF NOT EXISTS idx_push_queue_time ON push_queue(created_at);
CREATE TABLE IF NOT EXISTS push_log ( user_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (user_id, kind, day) );

-- Passar a liderança do grupo: vale quando a pessoa aceita
CREATE TABLE IF NOT EXISTS handovers (
  community_id TEXT PRIMARY KEY, to_id TEXT NOT NULL, created_at INTEGER NOT NULL
);

-- Encontros do grupo: steps é o roteiro em JSON [{t, min, ref, text}]
CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY, community_id TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT '', steps TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meetings ON meetings(community_id, day);
-- going: 1 vou, 0 não vou. present: marcado por quem lidera (só ele vê)
CREATE TABLE IF NOT EXISTS rsvps (
  meeting_id TEXT NOT NULL, user_id TEXT NOT NULL, going INTEGER, present INTEGER, PRIMARY KEY (meeting_id, user_id)
);

-- Versículos para memorizar: box é a etapa (0 a 6) e due o dia de relembrar
CREATE TABLE IF NOT EXISTS memory (
  user_id TEXT NOT NULL, book TEXT NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, verse_to INTEGER NOT NULL,
  box INTEGER NOT NULL DEFAULT 0, due TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, book, chapter, verse, verse_to)
);

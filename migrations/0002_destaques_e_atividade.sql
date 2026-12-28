-- Use SÓ se o banco já foi criado com a versão anterior do schema.sql
-- npx wrangler d1 execute biblia --remote --file=migrations/0002_destaques_e_atividade.sql
ALTER TABLE saved_verses ADD COLUMN color TEXT NOT NULL DEFAULT 'yellow';
ALTER TABLE notes ADD COLUMN verse_to INTEGER;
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

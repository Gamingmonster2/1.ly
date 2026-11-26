-- 1.ly metadata schema (D1). Media bytes live in R2, message history in Durable Objects until Phase 6.
-- SPDX-License-Identifier: MPL-2.0

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,
  firebase_uid    TEXT NOT NULL UNIQUE,
  email           TEXT,
  display_name    TEXT NOT NULL,
  matrix_user_id  TEXT,
  created_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL DEFAULT 'direct', -- direct | group
  title       TEXT,
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS room_members (
  room_id    TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  joined_at  INTEGER NOT NULL,
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS media_objects (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL,
  room_id       TEXT,
  r2_key        TEXT NOT NULL UNIQUE,
  content_type  TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS push_tokens (
  user_id     TEXT NOT NULL,
  token       TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'web', -- web | android
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, token)
);

CREATE INDEX IF NOT EXISTS idx_room_members_user ON room_members(user_id);
CREATE INDEX IF NOT EXISTS idx_media_owner ON media_objects(owner_id);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_tokens(user_id);

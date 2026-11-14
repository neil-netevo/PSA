-- Idempotent: run at every start.

-- Every Base44 entity record lives here; the record's own fields are in `data`.
CREATE TABLE IF NOT EXISTS records (
  entity        text        NOT NULL,
  id            text        NOT NULL,
  data          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_date  timestamptz NOT NULL DEFAULT now(),
  updated_date  timestamptz NOT NULL DEFAULT now(),
  created_by    text,
  created_by_id text,
  PRIMARY KEY (entity, id)
);
CREATE INDEX IF NOT EXISTS records_entity_created ON records (entity, created_date DESC);
CREATE INDEX IF NOT EXISTS records_data_gin ON records USING gin (data jsonb_path_ops);

-- App users (Base44's built-in User entity). Extra user fields live in `data`.
CREATE TABLE IF NOT EXISTS users (
  id            text        PRIMARY KEY,
  email         text        NOT NULL UNIQUE,
  full_name     text,
  role          text        NOT NULL DEFAULT 'user',
  data          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  password_hash text,
  disabled      boolean     NOT NULL DEFAULT false,
  token_version integer     NOT NULL DEFAULT 0,
  last_login    timestamptz,
  created_date  timestamptz NOT NULL DEFAULT now(),
  updated_date  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_tokens (
  token       text        PRIMARY KEY,
  user_id     text        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     text        NOT NULL,           -- 'reset' | 'invite'
  expires_at  timestamptz NOT NULL,
  used        boolean     NOT NULL DEFAULT false
);

-- Login attempts, for lockout after repeated failures.
CREATE TABLE IF NOT EXISTS login_attempts (
  email      text        NOT NULL,
  ip         text,
  ok         boolean     NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_email_at ON login_attempts (email, at DESC);

CREATE TABLE IF NOT EXISTS agent_conversations (
  id            text        PRIMARY KEY,
  agent_name    text        NOT NULL,
  created_by_id text,
  created_by    text,
  metadata      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  messages      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_date  timestamptz NOT NULL DEFAULT now(),
  updated_date  timestamptz NOT NULL DEFAULT now()
);

-- Last run time of each scheduled workflow, so restarts don't double-run or skip.
CREATE TABLE IF NOT EXISTS workflow_state (
  name      text        PRIMARY KEY,
  last_run  timestamptz,
  last_ok   boolean,
  last_error text
);

-- Phone/desktop push notifications (Web Push). One row per browser or phone that signed up.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint     text        PRIMARY KEY,
  user_id      text        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  keys         jsonb       NOT NULL,
  device       text,
  prefs        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_date timestamptz NOT NULL DEFAULT now(),
  last_ok      timestamptz,
  last_error   text,
  fail_count   integer     NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id);

-- Small server-owned settings (e.g. the push signing keys, made on first use).
CREATE TABLE IF NOT EXISTS server_kv (
  k text PRIMARY KEY,
  v jsonb NOT NULL
);

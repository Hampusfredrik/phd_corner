-- Core schema. Timestamps are Unix time in milliseconds.
-- name_key columns hold a normalised name (trimmed, Unicode NFC, lower-cased in JavaScript),
-- because SQLite's lower() only folds ASCII and would treat "Åsa" and "åsa" as different.

CREATE TABLE people (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL UNIQUE,
  colour     TEXT    NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE tags (
  id           INTEGER PRIMARY KEY,
  name         TEXT    NOT NULL,
  name_key     TEXT    NOT NULL,
  kind         TEXT    NOT NULL CHECK (kind IN ('topic', 'method', 'type')),
  colour_light TEXT,   -- NULL for paper types, which are shown as plain muted text
  colour_dark  TEXT,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (kind, name_key)
);

CREATE TABLE papers (
  id           INTEGER PRIMARY KEY,
  doi          TEXT    UNIQUE,            -- stored lower-case; NULL only for a PubMed record without a DOI
  pmid         TEXT    UNIQUE,
  title        TEXT    NOT NULL,
  authors_json TEXT    NOT NULL DEFAULT '[]',
  journal      TEXT,
  year         INTEGER,
  abstract     TEXT,
  oa_url       TEXT,
  note         TEXT    CHECK (note IS NULL OR length(note) <= 280),
  added_by     INTEGER REFERENCES people (id),
  added_at     INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (doi IS NOT NULL OR pmid IS NOT NULL)
);
CREATE INDEX papers_added_at ON papers (added_at DESC);

CREATE TABLE paper_tags (
  paper_id INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE,
  tag_id   INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (paper_id, tag_id)
);
CREATE INDEX paper_tags_tag ON paper_tags (tag_id);

CREATE TABLE reads (
  paper_id   INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE,
  person_id  INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  PRIMARY KEY (paper_id, person_id)
);

CREATE TABLE edits (
  id         INTEGER PRIMARY KEY,
  paper_id   INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE,
  person_id  INTEGER REFERENCES people (id) ON DELETE SET NULL,
  field      TEXT    NOT NULL,
  old_value  TEXT,
  new_value  TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX edits_paper ON edits (paper_id, created_at);

-- Failed login attempts, for the per-IP rate limit. Rows older than a day are deleted.
CREATE TABLE login_attempts (
  id         INTEGER PRIMARY KEY,
  ip         TEXT    NOT NULL,
  kind       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX login_attempts_ip ON login_attempts (ip, kind, created_at);

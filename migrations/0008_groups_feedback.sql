-- Research groups: optional, one per person, saved like names.
CREATE TABLE research_groups (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
ALTER TABLE people ADD COLUMN group_id INTEGER REFERENCES research_groups (id) ON DELETE SET NULL;

-- Feedback about the site, read on the admin page. The name is optional.
CREATE TABLE feedback (
  id         INTEGER PRIMARY KEY,
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  name       TEXT    CHECK (name IS NULL OR length(name) BETWEEN 1 AND 40),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

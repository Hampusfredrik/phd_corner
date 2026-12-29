-- Comments on a paper. Names are trust-based, as everywhere else; only the admin can delete.
CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  paper_id   INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE,
  person_id  INTEGER REFERENCES people (id) ON DELETE SET NULL,
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX comments_paper ON comments (paper_id, created_at);

-- "Read later": one mark per person per paper, like reads.
CREATE TABLE read_later (
  paper_id   INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE,
  person_id  INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  PRIMARY KEY (paper_id, person_id)
);
CREATE INDEX read_later_person ON read_later (person_id);

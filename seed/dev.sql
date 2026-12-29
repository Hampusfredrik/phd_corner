-- Sample data for local development only. Never run this against the production database.
INSERT OR IGNORE INTO people (name, name_key, colour) VALUES
  ('Hampus', 'hampus', '#1F6FB2'),
  ('Sara',   'sara',   '#A2492F'),
  ('Jonas',  'jonas',  '#2F6B4F'),
  ('Amira',  'amira',  '#6D4C7D'),
  ('Elin',   'elin',   '#8A5A0A');

INSERT OR IGNORE INTO tags (name, name_key, kind) VALUES
  ('Original study', 'original study', 'type'),
  ('Review',         'review',         'type'),
  ('Protocol',       'protocol',       'type');

-- Sample papers: the placeholders from the A5 design reference. Not real papers; the DOIs are made up.
-- Times are relative to now, so "New since your last visit" and relative times can be tried.
INSERT OR IGNORE INTO papers (doi, pmid, title, authors_json, journal, year, oa_url, oa_is_pdf, note, added_by, added_at) VALUES
  ('10.0000/sample-1', NULL, 'Remote versus in-clinic assessment of balance in Parkinson''s disease: a reliability study',
   '[{"family":"Andersson","given":"K"},{"family":"Berg","given":"L"},{"family":"Moreau","given":"T"},{"family":"Sample","given":"A"}]',
   'Sample Journal', 2026, 'https://example.org/sample-1.pdf', 1, 'Nice ICC set-up if you are planning a reliability study.',
   (SELECT id FROM people WHERE name_key = 'hampus'), unixepoch() * 1000 - 2 * 3600 * 1000),
  ('10.0000/sample-2', NULL, 'Task-specific training after stroke: a systematic review and meta-analysis',
   '[{"family":"Lind","given":"M"},{"family":"Okafor","given":"J"},{"family":"Svensson","given":"A"},{"family":"Sample","given":"B"}]',
   'Sample Journal', 2026, NULL, 0, 'Good example of pooling very different outcome measures.',
   (SELECT id FROM people WHERE name_key = 'sara'), unixepoch() * 1000 - 26 * 3600 * 1000),
  ('10.0000/sample-3', NULL, 'Leaders'' experiences of implementing digital consultations in primary care: an interview study',
   '[{"family":"Nilsson","given":"E"},{"family":"Haddad","given":"R"}]',
   'Sample Journal', 2025, 'https://example.org/sample-3', 0, 'The analysis section is a great template for reflexive thematic analysis.',
   (SELECT id FROM people WHERE name_key = 'jonas'), unixepoch() * 1000 - 3 * 86400 * 1000),
  ('10.0000/sample-4', NULL, 'Readiness to return to sport after ACL reconstruction: development and validation of a self-report scale',
   '[{"family":"Holm","given":"P"},{"family":"Ekström","given":"J"},{"family":"Ruiz","given":"C"},{"family":"Sample","given":"D"}]',
   'Sample Journal', 2026, NULL, 0, NULL,
   (SELECT id FROM people WHERE name_key = 'amira'), unixepoch() * 1000 - 4 * 86400 * 1000),
  ('10.0000/sample-5', NULL, 'Free-water imaging of the substantia nigra as a progression marker in early Parkinson''s disease: study protocol',
   '[{"family":"Chen","given":"Y"},{"family":"Larsen","given":"S"}]',
   'Sample Journal', 2026, 'https://example.org/sample-5.pdf', 1, 'Interesting for anyone combining imaging with clinical outcomes.',
   (SELECT id FROM people WHERE name_key = 'elin'), unixepoch() * 1000 - 6 * 86400 * 1000);

INSERT OR IGNORE INTO paper_tags (paper_id, tag_id)
  SELECT p.id, t.id FROM papers p JOIN tags t ON (p.doi, t.name_key) IN (
    VALUES ('10.0000/sample-1', 'parkinson''s disease'), ('10.0000/sample-1', 'psychometrics'), ('10.0000/sample-1', 'original study'),
           ('10.0000/sample-2', 'stroke'), ('10.0000/sample-2', 'rct'), ('10.0000/sample-2', 'review'),
           ('10.0000/sample-3', 'primary care'), ('10.0000/sample-3', 'qualitative'), ('10.0000/sample-3', 'original study'),
           ('10.0000/sample-4', 'sports injury'), ('10.0000/sample-4', 'psychometrics'), ('10.0000/sample-4', 'original study'),
           ('10.0000/sample-5', 'parkinson''s disease'), ('10.0000/sample-5', 'neuroimaging'), ('10.0000/sample-5', 'protocol'));

INSERT OR IGNORE INTO reads (paper_id, person_id)
  SELECT p.id, pe.id FROM papers p JOIN people pe ON (p.doi, pe.name_key) IN (
    VALUES ('10.0000/sample-2', 'jonas'), ('10.0000/sample-2', 'elin'),
           ('10.0000/sample-3', 'sara'), ('10.0000/sample-3', 'amira'), ('10.0000/sample-3', 'elin'), ('10.0000/sample-3', 'hampus'),
           ('10.0000/sample-4', 'sara'));

-- Sample data for local development only. Never run this against the production database.
-- Papers are added in phase 3, once the feed exists.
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

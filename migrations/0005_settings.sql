-- Values the admin page can change. Today only 'invite_token': a rotated invite token, which then
-- replaces the INVITE_TOKEN secret. Deleting the row goes back to the secret.
CREATE TABLE settings (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

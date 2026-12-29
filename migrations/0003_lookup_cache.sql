-- Cache of external lookups (Crossref, PubMed, Unpaywall), one row per source and identifier,
-- for example 'crossref:10.3390/s24113673'. value is JSON; 'null' means the source has no record.
-- Timeouts and errors are never cached, so a later retry asks the source again.
CREATE TABLE lookup_cache (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  fetched_at INTEGER NOT NULL
);

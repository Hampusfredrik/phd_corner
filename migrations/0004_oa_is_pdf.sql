-- 1 when Unpaywall's open-access link is a PDF (its url_for_pdf), so the link can say "(download)".
-- Papers saved before this column existed get 0 (plain "Free full text").
ALTER TABLE papers ADD COLUMN oa_is_pdf INTEGER NOT NULL DEFAULT 0;

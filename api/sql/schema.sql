-- GhostCite schema.
-- Two tables: the Retraction Watch registry, and a cache of the OpenAlex
-- citation graph so repeat checks cost nothing.

CREATE TABLE IF NOT EXISTS retracted (
    id              SERIAL PRIMARY KEY,
    openalex_id     TEXT UNIQUE,
    doi             TEXT UNIQUE,
    title           TEXT,
    retraction_year INT,
    retraction_date DATE,
    -- Verbatim RetractionNature: "Retraction", "Expression of Concern",
    -- "Correction", "Reinstatement". Treating all four as retractions
    -- misreports ~4% of the registry.
    nature          TEXT,
    -- The retraction was reversed. Excluded from flagging entirely, whatever
    -- other rows exist for the same DOI.
    reinstated      BOOLEAN DEFAULT FALSE,
    reason          TEXT
);

ALTER TABLE retracted ADD COLUMN IF NOT EXISTS retraction_date DATE;
ALTER TABLE retracted ADD COLUMN IF NOT EXISTS nature TEXT;
ALTER TABLE retracted ADD COLUMN IF NOT EXISTS reinstated BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_retracted_openalex ON retracted(openalex_id);

CREATE TABLE IF NOT EXISTS work_cache (
    openalex_id      TEXT PRIMARY KEY,
    doi              TEXT,
    title            TEXT,
    year             INT,
    publication_date TEXT,
    work_type        TEXT,
    cited_by_count   INT,
    is_retracted     BOOLEAN DEFAULT FALSE,
    -- Tombstone: OpenAlex returned nothing for this ID (merged or deleted
    -- work). Without it these are re-requested on every single check.
    not_found        BOOLEAN DEFAULT FALSE,
    referenced_works TEXT[],
    -- Author display names in OpenAlex order, and the journal. NULL means the
    -- row predates author caching and should be refetched; '{}' means the work
    -- was fetched and genuinely lists no authors.
    authors          TEXT[],
    venue            TEXT,
    fetched_at       TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS publication_date TEXT;
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS work_type TEXT;
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS cited_by_count INT;
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS is_retracted BOOLEAN DEFAULT FALSE;
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS not_found BOOLEAN DEFAULT FALSE;
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS authors TEXT[];
ALTER TABLE work_cache ADD COLUMN IF NOT EXISTS venue TEXT;

CREATE INDEX IF NOT EXISTS idx_work_cache_referenced_works
    ON work_cache USING GIN(referenced_works);
CREATE INDEX IF NOT EXISTS idx_work_cache_doi ON work_cache(doi);
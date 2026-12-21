-- Database-managed search dictionary, privacy-conscious search demand aggregates,
-- and short-lived receipt idempotency records.

CREATE TABLE "search_aliases" (
    "id" UUID NOT NULL,
    "seedKey" VARCHAR(80),
    "alias" VARCHAR(80) NOT NULL,
    "canonicalTerm" VARCHAR(80) NOT NULL,
    "normalizedAlias" VARCHAR(80) NOT NULL,
    "normalizedCanonicalTerm" VARCHAR(80) NOT NULL,
    "locale" VARCHAR(16) NOT NULL DEFAULT 'en',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "search_aliases_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "search_aliases_seedKey_key" ON "search_aliases"("seedKey");
CREATE UNIQUE INDEX "search_aliases_locale_normalizedAlias_normalizedCanonicalTerm_key" ON "search_aliases"("locale", "normalizedAlias", "normalizedCanonicalTerm");
CREATE INDEX "search_aliases_locale_isActive_normalizedAlias_idx" ON "search_aliases"("locale", "isActive", "normalizedAlias");
CREATE INDEX "search_aliases_locale_isActive_normalizedCanonicalTerm_idx" ON "search_aliases"("locale", "isActive", "normalizedCanonicalTerm");
CREATE INDEX "search_aliases_isActive_updatedAt_idx" ON "search_aliases"("isActive", "updatedAt");

CREATE TABLE "search_daily_demand" (
    "day" DATE NOT NULL,
    "locale" VARCHAR(16) NOT NULL,
    "normalizedTerm" VARCHAR(100) NOT NULL,
    "searchCount" INTEGER NOT NULL DEFAULT 0,
    "resultCount" INTEGER NOT NULL DEFAULT 0,
    "zeroResultCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "search_daily_demand_pkey" PRIMARY KEY ("day", "locale", "normalizedTerm")
);

CREATE INDEX "search_daily_demand_day_locale_searchCount_idx" ON "search_daily_demand"("day", "locale", "searchCount");
CREATE INDEX "search_daily_demand_day_locale_zeroResultCount_idx" ON "search_daily_demand"("day", "locale", "zeroResultCount");

CREATE TABLE "search_demand_events" (
    "id" UUID NOT NULL,
    "eventId" VARCHAR(64) NOT NULL,
    "receiptNonce" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_demand_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "search_demand_events_eventId_key" ON "search_demand_events"("eventId");
CREATE UNIQUE INDEX "search_demand_events_receiptNonce_key" ON "search_demand_events"("receiptNonce");
CREATE INDEX "search_demand_events_createdAt_idx" ON "search_demand_events"("createdAt");

-- Seed the previous hardcoded alias pairs. ON CONFLICT keeps later administrator edits.
INSERT INTO "search_aliases" ("id", "seedKey", "alias", "canonicalTerm", "normalizedAlias", "normalizedCanonicalTerm", "locale", "isActive", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'llm:llms', 'llms', 'llm', 'llms', 'llm', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'llm:large language model', 'large language model', 'llm', 'large language model', 'llm', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'llm:large language models', 'large language models', 'llm', 'large language models', 'llm', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ai:artificial intelligence', 'artificial intelligence', 'ai', 'artificial intelligence', 'ai', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ml:machine learning', 'machine learning', 'ml', 'machine learning', 'ml', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'nlp:natural language processing', 'natural language processing', 'nlp', 'natural language processing', 'nlp', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'js:javascript', 'javascript', 'js', 'javascript', 'js', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ts:typescript', 'typescript', 'ts', 'typescript', 'ts', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'db:dbs', 'dbs', 'db', 'dbs', 'db', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'db:database', 'database', 'db', 'database', 'db', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'db:databases', 'databases', 'db', 'databases', 'db', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'sql:structured query language', 'structured query language', 'sql', 'structured query language', 'sql', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'seo:search engine optimization', 'search engine optimization', 'seo', 'search engine optimization', 'seo', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ui:user interface', 'user interface', 'ui', 'user interface', 'ui', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ui:user interfaces', 'user interfaces', 'ui', 'user interfaces', 'ui', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ux:user experience', 'user experience', 'ux', 'user experience', 'ux', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'api:apis', 'apis', 'api', 'apis', 'api', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'api:application programming interface', 'application programming interface', 'api', 'application programming interface', 'api', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'api:application programming interfaces', 'application programming interfaces', 'api', 'application programming interfaces', 'api', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'jwst:james webb space telescope', 'james webb space telescope', 'jwst', 'james webb space telescope', 'jwst', 'en', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("seedKey") DO NOTHING;

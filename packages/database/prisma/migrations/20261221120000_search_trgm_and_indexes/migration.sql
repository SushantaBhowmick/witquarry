-- Enable trigram similarity for typo-tolerant search and indexed substring matching.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Full-text GIN index on article revision title + subtitle (matches the search query expression).
CREATE INDEX IF NOT EXISTS "article_revisions_title_subtitle_fts_idx"
  ON "article_revisions"
  USING GIN (
    (
      setweight(to_tsvector('english', coalesce("title", '')), 'A')
      || setweight(to_tsvector('english', coalesce("subtitle", '')), 'B')
    )
  );

-- Trigram GIN indexes for indexed ILIKE / similarity matching across searchable public metadata.
CREATE INDEX IF NOT EXISTS "article_revisions_title_trgm_idx"
  ON "article_revisions"
  USING GIN ("title" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "article_revisions_subtitle_trgm_idx"
  ON "article_revisions"
  USING GIN ("subtitle" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "category_translations_name_trgm_idx"
  ON "category_translations"
  USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "topic_translations_name_trgm_idx"
  ON "topic_translations"
  USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "tags_name_trgm_idx"
  ON "tags"
  USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "author_profiles_display_name_trgm_idx"
  ON "author_profiles"
  USING GIN ("displayName" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "author_profiles_username_trgm_idx"
  ON "author_profiles"
  USING GIN ("username" gin_trgm_ops);

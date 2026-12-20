-- Public lists read live articles newest first by first publication.
CREATE INDEX "article_locales_locale_firstPublishedAt_idx" ON "article_locales"("locale", "firstPublishedAt");

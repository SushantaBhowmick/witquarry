-- Additive indexes for confirmed analytics, catalog, and publication query patterns.
CREATE INDEX "users_status_idx" ON "users"("status");
CREATE INDEX "users_createdAt_idx" ON "users"("createdAt");
CREATE INDEX "author_profiles_createdAt_idx" ON "author_profiles"("createdAt");
CREATE INDEX "article_publications_createdAt_idx" ON "article_publications"("createdAt");
CREATE INDEX "article_revisions_topicIds_idx" ON "article_revisions" USING GIN ("topicIds");
CREATE INDEX "article_revisions_tagIds_idx" ON "article_revisions" USING GIN ("tagIds");

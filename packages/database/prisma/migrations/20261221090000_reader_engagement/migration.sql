-- Reader engagement: one reaction per reader per article, private bookmarks and author follows.
-- Composite primary keys are the final guard against duplicates. Additive only.
CREATE TYPE "ReactionType" AS ENUM ('LIKE', 'DISLIKE');

CREATE TABLE "article_reactions" (
    "userId" UUID NOT NULL,
    "articleId" UUID NOT NULL,
    "type" "ReactionType" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "article_reactions_pkey" PRIMARY KEY ("userId","articleId")
);

CREATE TABLE "article_bookmarks" (
    "userId" UUID NOT NULL,
    "articleId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "article_bookmarks_pkey" PRIMARY KEY ("userId","articleId")
);

CREATE TABLE "author_follows" (
    "followerId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "author_follows_pkey" PRIMARY KEY ("followerId","authorId")
);

CREATE INDEX "article_reactions_articleId_type_idx" ON "article_reactions"("articleId", "type");
CREATE INDEX "article_reactions_userId_type_updatedAt_idx" ON "article_reactions"("userId", "type", "updatedAt");
CREATE INDEX "article_bookmarks_userId_createdAt_idx" ON "article_bookmarks"("userId", "createdAt");
CREATE INDEX "article_bookmarks_articleId_idx" ON "article_bookmarks"("articleId");
CREATE INDEX "author_follows_authorId_idx" ON "author_follows"("authorId");
CREATE INDEX "author_follows_followerId_createdAt_idx" ON "author_follows"("followerId", "createdAt");

ALTER TABLE "article_reactions" ADD CONSTRAINT "article_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "article_reactions" ADD CONSTRAINT "article_reactions_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "article_bookmarks" ADD CONSTRAINT "article_bookmarks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "article_bookmarks" ADD CONSTRAINT "article_bookmarks_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "author_follows" ADD CONSTRAINT "author_follows_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "author_follows" ADD CONSTRAINT "author_follows_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "author_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

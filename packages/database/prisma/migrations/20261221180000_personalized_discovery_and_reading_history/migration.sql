-- AlterTable: add explicit opt-in reading history & personalization privacy controls
ALTER TABLE "reader_preferences"
  ADD COLUMN "readingHistoryEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "historyPersonalizationEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "historyClearedAt" TIMESTAMPTZ(3);

-- CreateTable: private per-user reading progress and history
CREATE TABLE "article_reading_progress" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "articleId" UUID NOT NULL,
  "publishedRevisionId" UUID NOT NULL,
  "progressPercent" INTEGER NOT NULL DEFAULT 0,
  "firstReadAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastReadAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "article_reading_progress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "article_reading_progress_percent_range" CHECK ("progressPercent" >= 0 AND "progressPercent" <= 100)
);

-- CreateIndex
CREATE UNIQUE INDEX "article_reading_progress_userId_articleId_key" ON "article_reading_progress"("userId", "articleId");
CREATE INDEX "article_reading_progress_userId_lastReadAt_id_idx" ON "article_reading_progress"("userId", "lastReadAt" DESC, "id" DESC);
CREATE INDEX "article_reading_progress_userId_completedAt_lastReadAt_idx" ON "article_reading_progress"("userId", "completedAt", "lastReadAt" DESC);
CREATE INDEX "article_reading_progress_articleId_idx" ON "article_reading_progress"("articleId");

-- AddForeignKey
ALTER TABLE "article_reading_progress"
  ADD CONSTRAINT "article_reading_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "article_reading_progress"
  ADD CONSTRAINT "article_reading_progress_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "ArticleContentType" AS ENUM ('ARTICLE', 'TUTORIAL', 'GUIDE', 'EXPLAINER', 'REVIEW');

-- CreateEnum
CREATE TYPE "ArticleWorkflowState" AS ENUM ('DRAFT');

-- CreateEnum
CREATE TYPE "ArticleRevisionKind" AS ENUM ('CHECKPOINT');

-- AlterEnum
ALTER TYPE "MediaPurpose" ADD VALUE 'ARTICLE_COVER';
ALTER TYPE "MediaPurpose" ADD VALUE 'ARTICLE_IMAGE';

-- CreateTable
CREATE TABLE "articles" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "contentType" "ArticleContentType" NOT NULL DEFAULT 'ARTICLE',
    "primaryLocale" VARCHAR(16) NOT NULL DEFAULT 'en',
    "creationKey" UUID NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_locales" (
    "id" UUID NOT NULL,
    "articleId" UUID NOT NULL,
    "locale" VARCHAR(16) NOT NULL,
    "slug" VARCHAR(96),
    "workflowState" "ArticleWorkflowState" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "article_locales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_workspaces" (
    "localeId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL DEFAULT '',
    "subtitle" VARCHAR(300) NOT NULL DEFAULT '',
    "content" JSONB NOT NULL,
    "coverAssetId" UUID,
    "categoryId" UUID,
    "seoTitle" VARCHAR(70) NOT NULL DEFAULT '',
    "seoDescription" VARCHAR(160) NOT NULL DEFAULT '',
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "lockVersion" INTEGER NOT NULL DEFAULT 0,
    "lastSaveId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "draft_workspaces_pkey" PRIMARY KEY ("localeId")
);

-- CreateTable
CREATE TABLE "article_draft_topics" (
    "localeId" UUID NOT NULL,
    "topicId" UUID NOT NULL,

    CONSTRAINT "article_draft_topics_pkey" PRIMARY KEY ("localeId","topicId")
);

-- CreateTable
CREATE TABLE "article_draft_tags" (
    "localeId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "article_draft_tags_pkey" PRIMARY KEY ("localeId","tagId")
);

-- CreateTable
CREATE TABLE "article_draft_media" (
    "localeId" UUID NOT NULL,
    "assetId" UUID NOT NULL,

    CONSTRAINT "article_draft_media_pkey" PRIMARY KEY ("localeId","assetId")
);

-- CreateTable
CREATE TABLE "article_revisions" (
    "id" UUID NOT NULL,
    "localeId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" "ArticleRevisionKind" NOT NULL DEFAULT 'CHECKPOINT',
    "contentType" "ArticleContentType" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "subtitle" VARCHAR(300) NOT NULL,
    "slug" VARCHAR(96),
    "content" JSONB NOT NULL,
    "coverAssetId" UUID,
    "categoryId" UUID,
    "topicIds" UUID[],
    "tagIds" UUID[],
    "seoTitle" VARCHAR(70) NOT NULL,
    "seoDescription" VARCHAR(160) NOT NULL,
    "wordCount" INTEGER NOT NULL,
    "contentHash" CHAR(64) NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_revision_media" (
    "revisionId" UUID NOT NULL,
    "assetId" UUID NOT NULL,

    CONSTRAINT "article_revision_media_pkey" PRIMARY KEY ("revisionId","assetId")
);

-- CreateTable
CREATE TABLE "article_sources" (
    "id" UUID NOT NULL,
    "draftId" UUID,
    "revisionId" UUID,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "url" VARCHAR(2048) NOT NULL,
    "notes" VARCHAR(1000) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_sources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "articles_authorId_archivedAt_updatedAt_idx" ON "articles"("authorId", "archivedAt", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "articles_authorId_creationKey_key" ON "articles"("authorId", "creationKey");

-- CreateIndex
CREATE UNIQUE INDEX "article_locales_articleId_locale_key" ON "article_locales"("articleId", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "article_locales_locale_slug_key" ON "article_locales"("locale", "slug");

-- CreateIndex
CREATE INDEX "draft_workspaces_coverAssetId_idx" ON "draft_workspaces"("coverAssetId");

-- CreateIndex
CREATE INDEX "draft_workspaces_categoryId_idx" ON "draft_workspaces"("categoryId");

-- CreateIndex
CREATE INDEX "article_draft_topics_topicId_idx" ON "article_draft_topics"("topicId");

-- CreateIndex
CREATE INDEX "article_draft_tags_tagId_idx" ON "article_draft_tags"("tagId");

-- CreateIndex
CREATE INDEX "article_draft_media_assetId_idx" ON "article_draft_media"("assetId");

-- CreateIndex
CREATE INDEX "article_revisions_localeId_kind_version_idx" ON "article_revisions"("localeId", "kind", "version");

-- CreateIndex
CREATE INDEX "article_revisions_coverAssetId_idx" ON "article_revisions"("coverAssetId");

-- CreateIndex
CREATE INDEX "article_revisions_categoryId_idx" ON "article_revisions"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "article_revisions_localeId_version_key" ON "article_revisions"("localeId", "version");

-- CreateIndex
CREATE INDEX "article_revision_media_assetId_idx" ON "article_revision_media"("assetId");

-- CreateIndex
CREATE INDEX "article_sources_draftId_position_idx" ON "article_sources"("draftId", "position");

-- CreateIndex
CREATE INDEX "article_sources_revisionId_position_idx" ON "article_sources"("revisionId", "position");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "author_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_locales" ADD CONSTRAINT "article_locales_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_workspaces" ADD CONSTRAINT "draft_workspaces_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "article_locales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_workspaces" ADD CONSTRAINT "draft_workspaces_coverAssetId_fkey" FOREIGN KEY ("coverAssetId") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_workspaces" ADD CONSTRAINT "draft_workspaces_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_topics" ADD CONSTRAINT "article_draft_topics_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "draft_workspaces"("localeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_topics" ADD CONSTRAINT "article_draft_topics_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_tags" ADD CONSTRAINT "article_draft_tags_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "draft_workspaces"("localeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_tags" ADD CONSTRAINT "article_draft_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_media" ADD CONSTRAINT "article_draft_media_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "draft_workspaces"("localeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_draft_media" ADD CONSTRAINT "article_draft_media_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "article_locales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_coverAssetId_fkey" FOREIGN KEY ("coverAssetId") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revision_media" ADD CONSTRAINT "article_revision_media_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "article_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revision_media" ADD CONSTRAINT "article_revision_media_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_sources" ADD CONSTRAINT "article_sources_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "draft_workspaces"("localeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_sources" ADD CONSTRAINT "article_sources_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "article_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Slugs are lowercase words joined by single dashes.
ALTER TABLE "article_locales" ADD CONSTRAINT "article_locales_slug_format"
  CHECK ("slug" IS NULL OR "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- A source belongs to exactly one draft or one revision.
ALTER TABLE "article_sources" ADD CONSTRAINT "article_sources_one_owner"
  CHECK (num_nonnulls("draftId", "revisionId") = 1);

ALTER TABLE "draft_workspaces" ADD CONSTRAINT "draft_workspaces_counters"
  CHECK ("lockVersion" >= 0 AND "wordCount" >= 0);

ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_counters"
  CHECK ("version" > 0 AND "wordCount" >= 0);
-- CreateEnum
CREATE TYPE "EditorialSubmissionStatus" AS ENUM ('IN_REVIEW', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'PUBLISHED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "EditorialDecisionKind" AS ENUM ('CHANGES_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PublicationAction" AS ENUM ('PUBLISHED', 'UNPUBLISHED');

-- AlterEnum
ALTER TYPE "ArticleWorkflowState" ADD VALUE 'IN_REVIEW';
ALTER TYPE "ArticleWorkflowState" ADD VALUE 'CHANGES_REQUESTED';
ALTER TYPE "ArticleWorkflowState" ADD VALUE 'APPROVED';
ALTER TYPE "ArticleWorkflowState" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "article_locales" ADD COLUMN     "firstPublishedAt" TIMESTAMPTZ(3),
ADD COLUMN     "publishedAt" TIMESTAMPTZ(3),
ADD COLUMN     "publishedRevisionId" UUID;

-- CreateTable
CREATE TABLE "editorial_submissions" (
    "id" UUID NOT NULL,
    "localeId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "EditorialSubmissionStatus" NOT NULL DEFAULT 'IN_REVIEW',
    "submittedById" UUID,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "editorial_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_decisions" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "reviewerId" UUID,
    "kind" "EditorialDecisionKind" NOT NULL,
    "feedback" VARCHAR(2000) NOT NULL DEFAULT '',
    "internalNote" VARCHAR(2000) NOT NULL DEFAULT '',
    "selfApproval" BOOLEAN NOT NULL DEFAULT false,
    "selfApprovalReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "editorial_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_publications" (
    "id" UUID NOT NULL,
    "localeId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "submissionId" UUID,
    "action" "PublicationAction" NOT NULL,
    "actorId" UUID,
    "reason" VARCHAR(500) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_publications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "editorial_submissions_status_submittedAt_idx" ON "editorial_submissions"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "editorial_submissions_localeId_submittedAt_idx" ON "editorial_submissions"("localeId", "submittedAt");

-- CreateIndex
CREATE INDEX "editorial_submissions_revisionId_idx" ON "editorial_submissions"("revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "editorial_submissions_localeId_number_key" ON "editorial_submissions"("localeId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "editorial_decisions_submissionId_key" ON "editorial_decisions"("submissionId");

-- CreateIndex
CREATE INDEX "editorial_decisions_reviewerId_idx" ON "editorial_decisions"("reviewerId");

-- CreateIndex
CREATE INDEX "article_publications_localeId_createdAt_idx" ON "article_publications"("localeId", "createdAt");

-- CreateIndex
CREATE INDEX "article_publications_revisionId_idx" ON "article_publications"("revisionId");

-- CreateIndex
CREATE INDEX "article_publications_submissionId_idx" ON "article_publications"("submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "article_locales_publishedRevisionId_key" ON "article_locales"("publishedRevisionId");

-- CreateIndex
CREATE INDEX "article_locales_locale_publishedAt_idx" ON "article_locales"("locale", "publishedAt");

-- AddForeignKey
ALTER TABLE "article_locales" ADD CONSTRAINT "article_locales_publishedRevisionId_fkey" FOREIGN KEY ("publishedRevisionId") REFERENCES "article_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_submissions" ADD CONSTRAINT "editorial_submissions_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "article_locales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_submissions" ADD CONSTRAINT "editorial_submissions_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "article_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_submissions" ADD CONSTRAINT "editorial_submissions_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "editorial_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_publications" ADD CONSTRAINT "article_publications_localeId_fkey" FOREIGN KEY ("localeId") REFERENCES "article_locales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_publications" ADD CONSTRAINT "article_publications_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "article_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_publications" ADD CONSTRAINT "article_publications_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "editorial_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_publications" ADD CONSTRAINT "article_publications_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One active (in review or approved) submission per article locale.
CREATE UNIQUE INDEX "editorial_submissions_one_active" ON "editorial_submissions"("localeId") WHERE "status" IN ('IN_REVIEW', 'APPROVED');

-- Requested changes and rejections always explain themselves to the author.
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_feedback_required" CHECK ("kind" = 'APPROVED' OR length(btrim("feedback")) > 0);

-- Owner self-approval is only valid with a recorded reason.
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_self_approval_reason" CHECK (NOT "selfApproval" OR length(btrim(coalesce("selfApprovalReason", ''))) > 0);

-- Unpublishing is always explained; publishing always comes from an approved submission.
ALTER TABLE "article_publications" ADD CONSTRAINT "article_publications_action_shape" CHECK (("action" = 'UNPUBLISHED' AND length(btrim("reason")) > 0) OR ("action" = 'PUBLISHED' AND "submissionId" IS NOT NULL));

-- A first publication time always accompanies a live version.
ALTER TABLE "article_locales" ADD CONSTRAINT "article_locales_published_dates" CHECK ("publishedRevisionId" IS NULL OR ("firstPublishedAt" IS NOT NULL AND "publishedAt" IS NOT NULL));
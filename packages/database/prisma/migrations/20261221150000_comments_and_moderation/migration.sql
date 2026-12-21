-- CreateEnum
CREATE TYPE "CommentStatus" AS ENUM ('VISIBLE', 'HIDDEN', 'DELETED');

-- CreateEnum
CREATE TYPE "CommentReportReason" AS ENUM ('SPAM', 'HARASSMENT', 'HATE', 'INAPPROPRIATE', 'PRIVACY', 'OTHER');

-- CreateEnum
CREATE TYPE "CommentReportStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "commentDisplayName" VARCHAR(80);

-- AlterTable
ALTER TABLE "articles" ADD COLUMN "commentsEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "articleId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "parentId" UUID,
    "body" VARCHAR(2000) NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'VISIBLE',
    "editedAt" TIMESTAMPTZ(3),
    "deletedAt" TIMESTAMPTZ(3),
    "hiddenAt" TIMESTAMPTZ(3),
    "hiddenReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_reports" (
    "id" UUID NOT NULL,
    "commentId" UUID NOT NULL,
    "reporterUserId" UUID NOT NULL,
    "reason" "CommentReportReason" NOT NULL,
    "description" VARCHAR(500),
    "reportedBody" VARCHAR(2000) NOT NULL,
    "status" "CommentReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolutionNote" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comment_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "comments_articleId_parentId_status_createdAt_id_idx" ON "comments"("articleId", "parentId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "comments_parentId_status_createdAt_id_idx" ON "comments"("parentId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "comments_userId_createdAt_id_idx" ON "comments"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "comments_status_createdAt_id_idx" ON "comments"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "comment_reports_status_createdAt_id_idx" ON "comment_reports"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "comment_reports_commentId_status_idx" ON "comment_reports"("commentId", "status");

-- CreateIndex
CREATE INDEX "comment_reports_reporterUserId_commentId_status_idx" ON "comment_reports"("reporterUserId", "commentId", "status");

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

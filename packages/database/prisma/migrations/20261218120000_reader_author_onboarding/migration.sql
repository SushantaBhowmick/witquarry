-- CreateEnum
CREATE TYPE "ReaderOnboardingStatus" AS ENUM ('COMPLETED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AuthorStatus" AS ENUM ('DRAFT_ONLY', 'ACTIVE', 'SUSPENDED', 'INACTIVE');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "dateOfBirth" DATE;

-- CreateTable
CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "icon" VARCHAR(40) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "showInOnboarding" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_translations" (
    "topicId" UUID NOT NULL,
    "locale" VARCHAR(16) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(280) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "topic_translations_pkey" PRIMARY KEY ("topicId","locale")
);

-- CreateTable
CREATE TABLE "reading_interests" (
    "userId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reading_interests_pkey" PRIMARY KEY ("userId","topicId")
);

-- CreateTable
CREATE TABLE "reader_preferences" (
    "userId" UUID NOT NULL,
    "onboardingStatus" "ReaderOnboardingStatus",
    "onboardingAt" TIMESTAMPTZ(3),
    "personalizationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reader_preferences_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "author_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "displayName" VARCHAR(80) NOT NULL,
    "username" VARCHAR(30) NOT NULL,
    "bio" VARCHAR(280),
    "status" "AuthorStatus" NOT NULL DEFAULT 'DRAFT_ONLY',
    "onboardedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "author_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "author_interests" (
    "authorId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "author_interests_pkey" PRIMARY KEY ("authorId","topicId")
);

-- CreateTable
CREATE TABLE "creator_terms_acceptances" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creator_terms_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "topics_slug_key" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "topics_isActive_displayOrder_idx" ON "topics"("isActive", "displayOrder");

-- CreateIndex
CREATE INDEX "reading_interests_topicId_idx" ON "reading_interests"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "author_profiles_userId_key" ON "author_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "author_profiles_username_key" ON "author_profiles"("username");

-- CreateIndex
CREATE INDEX "author_profiles_status_onboardedAt_idx" ON "author_profiles"("status", "onboardedAt");

-- CreateIndex
CREATE INDEX "author_profiles_onboardedAt_idx" ON "author_profiles"("onboardedAt");

-- CreateIndex
CREATE INDEX "author_interests_topicId_idx" ON "author_interests"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "creator_terms_acceptances_userId_version_key" ON "creator_terms_acceptances"("userId", "version");

-- CreateIndex
CREATE INDEX "audit_events_targetType_targetId_createdAt_idx" ON "audit_events"("targetType", "targetId", "createdAt");

-- AddForeignKey
ALTER TABLE "topic_translations" ADD CONSTRAINT "topic_translations_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reading_interests" ADD CONSTRAINT "reading_interests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reading_interests" ADD CONSTRAINT "reading_interests_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reader_preferences" ADD CONSTRAINT "reader_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_profiles" ADD CONSTRAINT "author_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_interests" ADD CONSTRAINT "author_interests_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "author_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_interests" ADD CONSTRAINT "author_interests_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creator_terms_acceptances" ADD CONSTRAINT "creator_terms_acceptances_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Usernames are stored normalized.
ALTER TABLE "author_profiles" ADD CONSTRAINT "author_profiles_username_normalized" CHECK ("username" = lower("username"));

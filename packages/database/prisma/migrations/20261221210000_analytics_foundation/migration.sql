-- CreateEnum
CREATE TYPE "AnalyticsEventType" AS ENUM ('PAGE_VIEW', 'ARTICLE_VIEW', 'QUALIFIED_READ');

-- CreateEnum
CREATE TYPE "TrafficSource" AS ENUM ('DIRECT', 'ORGANIC_SEARCH', 'SOCIAL', 'REFERRAL', 'CAMPAIGN', 'UNKNOWN');

-- AlterTable
ALTER TABLE "reader_preferences" ADD COLUMN "analyticsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "analytics_sessions" (
    "id" UUID NOT NULL,
    "visitorId" VARCHAR(64) NOT NULL,
    "sessionKey" VARCHAR(64) NOT NULL,
    "isAuthenticated" BOOLEAN NOT NULL DEFAULT false,
    "trafficSource" "TrafficSource" NOT NULL DEFAULT 'UNKNOWN',
    "referrerDomain" VARCHAR(120),
    "utmSource" VARCHAR(64),
    "utmMedium" VARCHAR(64),
    "utmCampaign" VARCHAR(64),
    "countryCode" VARCHAR(8) NOT NULL DEFAULT 'UNKNOWN',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" UUID NOT NULL,
    "eventId" VARCHAR(64) NOT NULL,
    "sessionId" UUID NOT NULL,
    "visitorId" VARCHAR(64) NOT NULL,
    "eventType" "AnalyticsEventType" NOT NULL,
    "pageType" VARCHAR(32) NOT NULL,
    "routePath" VARCHAR(200) NOT NULL,
    "articleId" UUID,
    "publishedRevisionId" UUID,
    "isAuthenticated" BOOLEAN NOT NULL DEFAULT false,
    "trafficSource" "TrafficSource" NOT NULL DEFAULT 'UNKNOWN',
    "countryCode" VARCHAR(8) NOT NULL DEFAULT 'UNKNOWN',
    "activeSeconds" INTEGER,
    "progressPercent" INTEGER,
    "eventDate" DATE NOT NULL,
    "dedupeKey" VARCHAR(160),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_daily_platform" (
    "date" DATE NOT NULL,
    "pageViews" INTEGER NOT NULL DEFAULT 0,
    "articleViews" INTEGER NOT NULL DEFAULT 0,
    "qualifiedReads" INTEGER NOT NULL DEFAULT 0,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "uniqueVisitors" INTEGER NOT NULL DEFAULT 0,
    "authenticatedViews" INTEGER NOT NULL DEFAULT 0,
    "anonymousViews" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_daily_platform_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "analytics_daily_article" (
    "date" DATE NOT NULL,
    "articleId" UUID NOT NULL,
    "articleViews" INTEGER NOT NULL DEFAULT 0,
    "qualifiedReads" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_daily_article_pkey" PRIMARY KEY ("date","articleId")
);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_sessions_sessionKey_key" ON "analytics_sessions"("sessionKey");

-- CreateIndex
CREATE INDEX "analytics_sessions_visitorId_startedAt_idx" ON "analytics_sessions"("visitorId", "startedAt");

-- CreateIndex
CREATE INDEX "analytics_sessions_startedAt_idx" ON "analytics_sessions"("startedAt");

-- CreateIndex
CREATE INDEX "analytics_sessions_lastActivityAt_idx" ON "analytics_sessions"("lastActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_events_eventId_key" ON "analytics_events"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_events_dedupeKey_key" ON "analytics_events"("dedupeKey");

-- CreateIndex
CREATE INDEX "analytics_events_eventDate_eventType_idx" ON "analytics_events"("eventDate", "eventType");

-- CreateIndex
CREATE INDEX "analytics_events_articleId_eventDate_eventType_idx" ON "analytics_events"("articleId", "eventDate", "eventType");

-- CreateIndex
CREATE INDEX "analytics_events_sessionId_createdAt_idx" ON "analytics_events"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "analytics_events_visitorId_eventDate_idx" ON "analytics_events"("visitorId", "eventDate");

-- CreateIndex
CREATE INDEX "analytics_daily_article_articleId_date_idx" ON "analytics_daily_article"("articleId", "date");

-- AddForeignKey
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "analytics_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_daily_article" ADD CONSTRAINT "analytics_daily_article_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

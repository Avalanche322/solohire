-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Source" AS ENUM ('DOU', 'DJINNI', 'LOCAL', 'LINKEDIN', 'INDEED', 'MANUAL');

-- CreateEnum
CREATE TYPE "Experience" AS ENUM ('JUNIOR', 'MIDDLE', 'SENIOR', 'LEAD');

-- CreateEnum
CREATE TYPE "PostingStatus" AS ENUM ('INBOX', 'SAVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'SENT', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('RESUME', 'LETTER');

-- CreateEnum
CREATE TYPE "VersionOrigin" AS ENUM ('WRITTEN', 'EDITED', 'RESTORED', 'CHAT');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'CLAUDE');

-- CreateTable
CREATE TABLE "profile" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "data" JSONB NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_searches" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "titles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[],
    "byTechnology" "Source"[] DEFAULT ARRAY['DJINNI']::"Source"[],
    "excludeWords" TEXT[],
    "excludeCompanies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excludeLanguages" TEXT[] DEFAULT ARRAY['pl']::TEXT[],
    "experience" "Experience"[],
    "cities" TEXT[],
    "remoteOnly" BOOLEAN NOT NULL DEFAULT false,
    "maxAgeHours" INTEGER,
    "country" TEXT NOT NULL DEFAULT 'pl',
    "sources" "Source"[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_runs" (
    "id" TEXT NOT NULL,
    "searchId" TEXT NOT NULL,
    "source" "Source" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "ok" BOOLEAN,
    "found" INTEGER NOT NULL DEFAULT 0,
    "added" INTEGER NOT NULL DEFAULT 0,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "warning" TEXT,
    "error" TEXT,

    CONSTRAINT "source_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postings" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL DEFAULT '',
    "place" TEXT NOT NULL DEFAULT '',
    "cities" TEXT[],
    "remote" BOOLEAN,
    "salaryMin" INTEGER,
    "salaryMax" INTEGER,
    "salaryCurrency" TEXT,
    "salaryPeriod" TEXT,
    "salaryApprox" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL DEFAULT '',
    "complete" BOOLEAN NOT NULL DEFAULT true,
    "language" TEXT,
    "postedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "status" "PostingStatus" NOT NULL DEFAULT 'INBOX',
    "seenAt" TIMESTAMP(3),
    "titleKey" TEXT NOT NULL,
    "titleWords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "companyKey" TEXT NOT NULL,
    "groupKey" TEXT NOT NULL,
    "keepAnyway" BOOLEAN NOT NULL DEFAULT false,
    "mentionsKey" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requirements" JSONB,
    "score" INTEGER,
    "scoreLines" JSONB,
    "scoreBreakdown" JSONB,
    "scoredAt" TIMESTAMP(3),
    "scoredBy" TEXT,

    CONSTRAINT "postings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "posting_mentions" (
    "postingId" TEXT NOT NULL,
    "technology" TEXT NOT NULL,
    "hides" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "line" TEXT NOT NULL,

    CONSTRAINT "posting_mentions_pkey" PRIMARY KEY ("postingId","technology")
);

-- CreateTable
CREATE TABLE "posting_sources" (
    "id" TEXT NOT NULL,
    "postingId" TEXT NOT NULL,
    "source" "Source" NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "posting_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" TEXT NOT NULL,
    "postingId" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT NOT NULL DEFAULT '',
    "remindOn" DATE,
    "remindText" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_events" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL,
    "on" DATE NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "versionIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "postingId" TEXT NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'modern',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "origin" "VersionOrigin" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_messages" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "text" TEXT NOT NULL,
    "versionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "key" TEXT,
    "payload" JSONB NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "result" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notBefore" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_PostingToSavedSearch" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_PostingToSavedSearch_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "source_runs_searchId_source_startedAt_idx" ON "source_runs"("searchId", "source", "startedAt");

-- CreateIndex
CREATE INDEX "source_runs_source_startedAt_idx" ON "source_runs"("source", "startedAt");

-- CreateIndex
CREATE INDEX "postings_companyKey_titleKey_idx" ON "postings"("companyKey", "titleKey");

-- CreateIndex
CREATE INDEX "postings_groupKey_idx" ON "postings"("groupKey");

-- CreateIndex
CREATE INDEX "postings_status_createdAt_idx" ON "postings"("status", "createdAt");

-- CreateIndex
CREATE INDEX "posting_sources_postingId_idx" ON "posting_sources"("postingId");

-- CreateIndex
CREATE UNIQUE INDEX "posting_sources_source_externalId_key" ON "posting_sources"("source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "applications_postingId_key" ON "applications"("postingId");

-- CreateIndex
CREATE INDEX "applications_status_idx" ON "applications"("status");

-- CreateIndex
CREATE INDEX "application_events_applicationId_createdAt_idx" ON "application_events"("applicationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "documents_postingId_kind_key" ON "documents"("postingId", "kind");

-- CreateIndex
CREATE INDEX "document_versions_documentId_createdAt_idx" ON "document_versions"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "document_messages_documentId_createdAt_idx" ON "document_messages"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "jobs_status_createdAt_idx" ON "jobs"("status", "createdAt");

-- CreateIndex
CREATE INDEX "jobs_key_status_idx" ON "jobs"("key", "status");

-- CreateIndex
CREATE INDEX "_PostingToSavedSearch_B_index" ON "_PostingToSavedSearch"("B");

-- AddForeignKey
ALTER TABLE "source_runs" ADD CONSTRAINT "source_runs_searchId_fkey" FOREIGN KEY ("searchId") REFERENCES "saved_searches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posting_mentions" ADD CONSTRAINT "posting_mentions_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posting_sources" ADD CONSTRAINT "posting_sources_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_messages" ADD CONSTRAINT "document_messages_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PostingToSavedSearch" ADD CONSTRAINT "_PostingToSavedSearch_A_fkey" FOREIGN KEY ("A") REFERENCES "postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PostingToSavedSearch" ADD CONSTRAINT "_PostingToSavedSearch_B_fkey" FOREIGN KEY ("B") REFERENCES "saved_searches"("id") ON DELETE CASCADE ON UPDATE CASCADE;


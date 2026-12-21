CREATE TYPE "BotRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'BLOCKED', 'FAILED');

ALTER TABLE "Lead" ADD COLUMN "sourceRecordId" TEXT;
CREATE UNIQUE INDEX "Lead_sourceRecordId_key" ON "Lead"("sourceRecordId");

CREATE TABLE "BotRun" (
    "id" TEXT NOT NULL,
    "botKey" TEXT NOT NULL,
    "status" "BotRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "foundCount" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "error" TEXT,
    "details" JSONB,
    CONSTRAINT "BotRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BotRun_botKey_startedAt_idx" ON "BotRun"("botKey", "startedAt");
CREATE INDEX "BotRun_status_startedAt_idx" ON "BotRun"("status", "startedAt");

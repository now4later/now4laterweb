ALTER TABLE "Lead"
  ADD COLUMN "businessName" TEXT,
  ADD COLUMN "website" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "state" TEXT,
  ADD COLUMN "sourceUrl" TEXT,
  ADD COLUMN "serviceInterest" TEXT;

CREATE INDEX "Lead_businessName_idx" ON "Lead"("businessName");

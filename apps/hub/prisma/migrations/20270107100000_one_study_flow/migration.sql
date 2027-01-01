-- A saved search that is run again is a new search, the child of the old one.
ALTER TABLE "SavedSearch" ADD COLUMN "parentId" TEXT;
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "SavedSearch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SavedSearch_parentId_idx" ON "SavedSearch"("parentId");

-- A study rests on one version of one saved search, fixed from the start.
ALTER TABLE "FeasibilityStudy" ADD COLUMN "savedVersion" INTEGER;
UPDATE "FeasibilityStudy" s SET "savedVersion" = (
  SELECT MAX(v."number") FROM "SavedSearchVersion" v WHERE v."searchId" = s."savedSearchId" AND v."createdAt" <= s."createdAt"
) WHERE s."startSearch" <> '' AND s."savedSearchId" IS NOT NULL;
UPDATE "FeasibilityStudy" SET "search" = "startSearch" WHERE "search" = '' AND "startSearch" <> '';
ALTER TABLE "FeasibilityStudy" DROP COLUMN "startSearch";
ALTER TABLE "FeasibilityStudy" DROP COLUMN "withPartners";

ALTER TABLE "FeasibilityPublicRun" ADD COLUMN "ranking" JSONB;

-- Hospitals and data partners are asked alike: one list of who is asked. Requests to partners keep their ids, so their counts stay theirs.
ALTER TABLE "FeasibilityHospital" ALTER COLUMN "candidateId" DROP NOT NULL;
ALTER TABLE "FeasibilityHospital" ADD COLUMN "partnerId" TEXT,
  ADD COLUMN "packVersion" INTEGER,
  ADD COLUMN "reason" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "governance" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "fit" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "countSource" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "dataAsOf" TEXT NOT NULL DEFAULT '';
INSERT INTO "FeasibilityHospital" ("id", "studyId", "partnerId", "status", "packVersion", "sentAt", "reason", "governance", "fit", "countSource", "dataAsOf", "notes", "addedBy", "addedAt", "updatedAt")
  SELECT "id", "studyId", "partnerId", CASE "status" WHEN 'received' THEN 'answered' ELSE "status" END, "packVersion", "sentAt", "reason", "governance", "fit", "countSource", "dataAsOf", "notes", '', "createdAt", "updatedAt" FROM "FeasibilityStudyPartner";
ALTER TABLE "FeasibilityHospital" ADD CONSTRAINT "FeasibilityHospital_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "DataPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "FeasibilityHospital_studyId_partnerId_key" ON "FeasibilityHospital"("studyId", "partnerId");

ALTER TABLE "FeasibilityCount" DROP CONSTRAINT "FeasibilityCount_studyPartnerId_fkey";
ALTER TABLE "FeasibilityCount" RENAME COLUMN "studyPartnerId" TO "hospitalId";
ALTER INDEX "FeasibilityCount_studyPartnerId_metric_key" RENAME TO "FeasibilityCount_hospitalId_metric_key";
ALTER TABLE "FeasibilityCount" ADD CONSTRAINT "FeasibilityCount_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "FeasibilityHospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
DROP TABLE "FeasibilityStudyPartner";

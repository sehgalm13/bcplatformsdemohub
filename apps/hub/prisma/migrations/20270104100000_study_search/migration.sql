-- A study's own search in Site Intelligence, and an optional link to a saved search from before the protocol
ALTER TABLE "FeasibilityStudy" ADD COLUMN "search" TEXT NOT NULL DEFAULT '';
ALTER TABLE "FeasibilityStudy" ADD COLUMN "savedSearchId" TEXT;
ALTER TABLE "FeasibilityStudy" ADD CONSTRAINT "FeasibilityStudy_savedSearchId_fkey" FOREIGN KEY ("savedSearchId") REFERENCES "SavedSearch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

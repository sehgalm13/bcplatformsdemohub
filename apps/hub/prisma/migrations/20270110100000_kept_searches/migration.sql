-- Searches and source answers that outlive a restart (the free server sleeps after 15 idle minutes)
CREATE TABLE "KeptSearch" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "KeptSearch_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "KeptSearch_at_idx" ON "KeptSearch"("at");
-- Already compressed: the database need not try again
ALTER TABLE "KeptSearch" ALTER COLUMN "data" SET STORAGE EXTERNAL;

CREATE TABLE "SourceAnswer" (
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "answer" JSONB NOT NULL,

    CONSTRAINT "SourceAnswer_pkey" PRIMARY KEY ("kind","key")
);
CREATE INDEX "SourceAnswer_at_idx" ON "SourceAnswer"("at");

-- Lists read by their parent had to go through the whole table
CREATE INDEX "SavedSearchComment_searchId_idx" ON "SavedSearchComment"("searchId");
CREATE INDEX "SavedSearchLink_searchId_idx" ON "SavedSearchLink"("searchId");
CREATE INDEX "SavedSearchView_linkId_idx" ON "SavedSearchView"("linkId");
CREATE INDEX "SavedSearchMember_username_idx" ON "SavedSearchMember"("username");
CREATE INDEX "FeasibilityStudy_savedSearchId_idx" ON "FeasibilityStudy"("savedSearchId");

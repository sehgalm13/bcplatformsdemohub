-- A search goes through every page of Site Intelligence in order; what each page found is kept until it is saved from Results.
CREATE TABLE "SearchRun" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "countries" TEXT[],
    "fromId" TEXT,
    "studyId" TEXT,
    "savedId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SearchRun_username_key_key" ON "SearchRun"("username", "key");
CREATE INDEX "SearchRun_updatedAt_idx" ON "SearchRun"("updatedAt");

CREATE TABLE "SearchRunStep" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "took" TEXT NOT NULL DEFAULT '',
    "takenAt" TIMESTAMP(3),
    "snapshot" JSONB,
    "error" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "SearchRunStep_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SearchRunStep_runId_step_key" ON "SearchRunStep"("runId", "step");
ALTER TABLE "SearchRunStep" ADD CONSTRAINT "SearchRunStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SearchRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SavedSearchVersion" ADD COLUMN "steps" JSONB;

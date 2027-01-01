-- The questions a feasibility study asks hospitals, and what each answered.
ALTER TABLE "FeasibilityStudy" ADD COLUMN "hospitalQuestions" JSONB;

CREATE TABLE "FeasibilityHospital" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'not_sent',
    "version" INTEGER,
    "sentAt" TIMESTAMP(3),
    "answers" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT NOT NULL DEFAULT '',
    "addedBy" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeasibilityHospital_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FeasibilityHospital_candidateId_key" ON "FeasibilityHospital"("candidateId");
CREATE INDEX "FeasibilityHospital_studyId_idx" ON "FeasibilityHospital"("studyId");
ALTER TABLE "FeasibilityHospital" ADD CONSTRAINT "FeasibilityHospital_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeasibilityHospital" ADD CONSTRAINT "FeasibilityHospital_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "FeasibilityCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

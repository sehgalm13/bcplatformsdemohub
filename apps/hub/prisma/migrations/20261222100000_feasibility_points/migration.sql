-- Who settles an item's open decision: the customer (in the questions email) or the team
ALTER TABLE "FeasibilityItem" ADD COLUMN "decisionFor" TEXT NOT NULL DEFAULT 'customer';

-- Points to settle about the study as a whole
CREATE TABLE "FeasibilityQuestion" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "askedOf" TEXT NOT NULL DEFAULT 'customer',
    "answer" TEXT NOT NULL DEFAULT '',
    "settledBy" TEXT NOT NULL DEFAULT '',
    "settledAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeasibilityQuestion_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "FeasibilityQuestion" ADD CONSTRAINT "FeasibilityQuestion_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

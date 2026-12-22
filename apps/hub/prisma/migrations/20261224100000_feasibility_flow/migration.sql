-- AI reading of the protocol is always allowed (the user's decision, December 2026): the per-study answer goes.
ALTER TABLE "FeasibilityStudy" DROP COLUMN "aiAllowed";
-- The questions email to the customer, recorded when sent; protocol sentences marked as needing no item.
ALTER TABLE "FeasibilityStudy" ADD COLUMN "questionsSent" JSONB;
ALTER TABLE "FeasibilityStudy" ADD COLUMN "uncoveredChecked" TEXT[] DEFAULT ARRAY[]::TEXT[];

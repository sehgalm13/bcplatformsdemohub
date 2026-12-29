-- AlterTable
ALTER TABLE "DiseaseOverview" ADD COLUMN "care" JSONB,
ADD COLUMN "careAt" TIMESTAMP(3),
ADD COLUMN "careVersion" TEXT NOT NULL DEFAULT '';

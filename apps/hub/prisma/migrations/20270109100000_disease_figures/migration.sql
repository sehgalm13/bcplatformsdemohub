-- How common a disease is, per country looked for
ALTER TABLE "DiseaseOverview" ADD COLUMN "figures" JSONB;
ALTER TABLE "DiseaseOverview" ADD COLUMN "figuresAt" TIMESTAMP(3);
ALTER TABLE "DiseaseOverview" ADD COLUMN "figuresVersion" TEXT NOT NULL DEFAULT '';

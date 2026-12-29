-- CreateTable
CREATE TABLE "DiseaseOverview" (
    "key" TEXT NOT NULL,
    "text" JSONB,
    "textAt" TIMESTAMP(3),
    "textVersion" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "medicines" JSONB,
    "medicinesAt" TIMESTAMP(3),
    "medVersion" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "DiseaseOverview_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "DiseaseOverview_textAt_idx" ON "DiseaseOverview"("textAt");

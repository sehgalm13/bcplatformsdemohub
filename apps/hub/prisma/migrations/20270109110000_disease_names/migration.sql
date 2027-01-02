-- The names of a disease Claude gathered when it was first searched
CREATE TABLE "DiseaseNames" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "names" TEXT[],
    "short" TEXT[],
    "version" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiseaseNames_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "DiseaseNames_at_idx" ON "DiseaseNames"("at");

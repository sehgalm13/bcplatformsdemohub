-- How many participants a paper studied, as Claude read it from the public title and abstract: read once per paper.
CREATE TABLE "PaperReading" (
    "id" TEXT NOT NULL,
    "counts" INTEGER[],
    "units" TEXT[],
    "planned" BOOLEAN NOT NULL DEFAULT false,
    "said" TEXT NOT NULL DEFAULT '',
    "version" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaperReading_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PaperReading_readAt_idx" ON "PaperReading"("readAt");

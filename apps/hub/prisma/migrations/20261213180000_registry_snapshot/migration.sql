-- CreateTable
CREATE TABLE "RegistrySnapshot" (
    "source" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "records" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "RegistrySnapshot_pkey" PRIMARY KEY ("source")
);

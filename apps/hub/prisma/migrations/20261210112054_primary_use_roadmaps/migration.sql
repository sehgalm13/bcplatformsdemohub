-- CreateTable
CREATE TABLE "IntegrationRoadmap" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "demoKey" TEXT,
    "setting" TEXT NOT NULL,
    "lead" TEXT NOT NULL,
    "notApplicable" JSONB NOT NULL DEFAULT '[]',
    "progress" JSONB NOT NULL DEFAULT '{}',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationRoadmap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationSystem" (
    "id" TEXT NOT NULL,
    "roadmapId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supplier" TEXT NOT NULL DEFAULT '',
    "supplierStatus" TEXT NOT NULL DEFAULT 'unknown',
    "levels" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationSystem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationRoadmap_demoKey_key" ON "IntegrationRoadmap"("demoKey");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationSystem_roadmapId_key_key" ON "IntegrationSystem"("roadmapId", "key");

-- AddForeignKey
ALTER TABLE "IntegrationRoadmap" ADD CONSTRAINT "IntegrationRoadmap_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationSystem" ADD CONSTRAINT "IntegrationSystem_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "IntegrationRoadmap"("id") ON DELETE CASCADE ON UPDATE CASCADE;

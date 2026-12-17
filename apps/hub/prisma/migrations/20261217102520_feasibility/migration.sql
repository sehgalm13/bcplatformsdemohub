-- AlterTable
ALTER TABLE "AccountPage" ADD COLUMN     "feasibilityReportId" TEXT;

-- CreateTable
CREATE TABLE "FeasibilityStudy" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "protocolRef" TEXT NOT NULL DEFAULT '',
    "lead" TEXT NOT NULL DEFAULT '',
    "studyTypes" TEXT[],
    "protocolText" TEXT NOT NULL DEFAULT '',
    "protocolSource" TEXT NOT NULL DEFAULT '',
    "protocolPages" JSONB,
    "aiAllowed" BOOLEAN,
    "reading" JSONB,
    "condition" TEXT NOT NULL DEFAULT '',
    "countries" TEXT[],
    "withPartners" BOOLEAN NOT NULL DEFAULT false,
    "publicAssessment" JSONB,
    "partnerAssessment" JSONB,
    "notes" TEXT NOT NULL DEFAULT '',
    "sample" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeasibilityStudy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityItem" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "arm" TEXT NOT NULL DEFAULT '',
    "wording" TEXT NOT NULL,
    "domain" TEXT NOT NULL DEFAULT 'other',
    "codes" JSONB NOT NULL DEFAULT '[]',
    "values" JSONB NOT NULL DEFAULT '{}',
    "window" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "quote" TEXT NOT NULL DEFAULT '',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "decision" TEXT NOT NULL DEFAULT '',
    "confirmedBy" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeasibilityItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityPublicRun" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "ranBy" TEXT NOT NULL,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeasibilityPublicRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityCandidate" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "runId" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT '',
    "data" JSONB NOT NULL,
    "fit" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT NOT NULL DEFAULT '',
    "addedBy" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeasibilityCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityPack" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "metrics" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeasibilityPack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataPartner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "setting" TEXT NOT NULL DEFAULT '',
    "dataModel" TEXT NOT NULL DEFAULT '',
    "dataPeriod" TEXT NOT NULL DEFAULT '',
    "refresh" TEXT NOT NULL DEFAULT '',
    "accessRoute" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityStudyPartner" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'not_sent',
    "packVersion" INTEGER,
    "sentAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "reason" TEXT NOT NULL DEFAULT '',
    "governance" JSONB NOT NULL DEFAULT '[]',
    "fit" JSONB NOT NULL DEFAULT '{}',
    "countSource" TEXT NOT NULL DEFAULT '',
    "dataAsOf" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeasibilityStudyPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityCount" (
    "id" TEXT NOT NULL,
    "studyPartnerId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "small" BOOLEAN NOT NULL DEFAULT false,
    "packVersion" INTEGER NOT NULL,
    "enteredBy" TEXT NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeasibilityCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityReport" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "customer" JSONB NOT NULL,
    "internal" JSONB NOT NULL,
    "issuedBy" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeasibilityReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeasibilityLog" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "FeasibilityLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeasibilityCandidate_studyId_key_key" ON "FeasibilityCandidate"("studyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "FeasibilityPack_studyId_version_key" ON "FeasibilityPack"("studyId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "DataPartner_name_key" ON "DataPartner"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FeasibilityStudyPartner_studyId_partnerId_key" ON "FeasibilityStudyPartner"("studyId", "partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "FeasibilityCount_studyPartnerId_metric_key" ON "FeasibilityCount"("studyPartnerId", "metric");

-- CreateIndex
CREATE UNIQUE INDEX "FeasibilityReport_studyId_version_key" ON "FeasibilityReport"("studyId", "version");

-- CreateIndex
CREATE INDEX "FeasibilityLog_studyId_at_idx" ON "FeasibilityLog"("studyId", "at");

-- AddForeignKey
ALTER TABLE "AccountPage" ADD CONSTRAINT "AccountPage_feasibilityReportId_fkey" FOREIGN KEY ("feasibilityReportId") REFERENCES "FeasibilityReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityStudy" ADD CONSTRAINT "FeasibilityStudy_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityItem" ADD CONSTRAINT "FeasibilityItem_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityPublicRun" ADD CONSTRAINT "FeasibilityPublicRun_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityCandidate" ADD CONSTRAINT "FeasibilityCandidate_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityCandidate" ADD CONSTRAINT "FeasibilityCandidate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "FeasibilityPublicRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityPack" ADD CONSTRAINT "FeasibilityPack_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityStudyPartner" ADD CONSTRAINT "FeasibilityStudyPartner_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityStudyPartner" ADD CONSTRAINT "FeasibilityStudyPartner_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "DataPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityCount" ADD CONSTRAINT "FeasibilityCount_studyPartnerId_fkey" FOREIGN KEY ("studyPartnerId") REFERENCES "FeasibilityStudyPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityReport" ADD CONSTRAINT "FeasibilityReport_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeasibilityLog" ADD CONSTRAINT "FeasibilityLog_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "FeasibilityStudy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

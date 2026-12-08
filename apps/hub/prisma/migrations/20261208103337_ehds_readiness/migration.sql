-- AlterTable
ALTER TABLE "AccountPage" ADD COLUMN     "engagementId" TEXT;

-- CreateTable
CREATE TABLE "ReadinessEngagement" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "demoKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "startDate" TIMESTAMP(3) NOT NULL,
    "leadExpert" TEXT NOT NULL,
    "targets" JSONB NOT NULL DEFAULT '{}',
    "horizonOverrides" JSONB NOT NULL DEFAULT '{}',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadinessEngagement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadinessAnswer" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "maturity" INTEGER,
    "evidence" TEXT NOT NULL DEFAULT '',
    "validated" BOOLEAN NOT NULL DEFAULT false,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadinessAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadinessDomainNote" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "clientSummary" TEXT NOT NULL DEFAULT '',
    "internalNotes" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadinessDomainNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadinessActivity" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'todo',
    "note" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadinessActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreAssessmentLink" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreAssessmentLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreAssessmentLog" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT NOT NULL,

    CONSTRAINT "PreAssessmentLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreAssessmentResponse" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "linkId" TEXT,
    "role" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreAssessmentResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessEngagement_demoKey_key" ON "ReadinessEngagement"("demoKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessAnswer_engagementId_questionId_key" ON "ReadinessAnswer"("engagementId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessDomainNote_engagementId_domainId_key" ON "ReadinessDomainNote"("engagementId", "domainId");

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessActivity_engagementId_activityId_key" ON "ReadinessActivity"("engagementId", "activityId");

-- CreateIndex
CREATE UNIQUE INDEX "PreAssessmentLink_tokenHash_key" ON "PreAssessmentLink"("tokenHash");

-- AddForeignKey
ALTER TABLE "AccountPage" ADD CONSTRAINT "AccountPage_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessEngagement" ADD CONSTRAINT "ReadinessEngagement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessAnswer" ADD CONSTRAINT "ReadinessAnswer_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessDomainNote" ADD CONSTRAINT "ReadinessDomainNote_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessActivity" ADD CONSTRAINT "ReadinessActivity_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreAssessmentLink" ADD CONSTRAINT "PreAssessmentLink_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreAssessmentLog" ADD CONSTRAINT "PreAssessmentLog_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "PreAssessmentLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreAssessmentResponse" ADD CONSTRAINT "PreAssessmentResponse_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "ReadinessEngagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreAssessmentResponse" ADD CONSTRAINT "PreAssessmentResponse_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "PreAssessmentLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;

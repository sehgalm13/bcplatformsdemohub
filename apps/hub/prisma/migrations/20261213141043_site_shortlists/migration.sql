-- CreateTable
CREATE TABLE "SiteShortlist" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT '',
    "accountId" TEXT,
    "search" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "SiteShortlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteShortlistEntry" (
    "id" TEXT NOT NULL,
    "shortlistId" TEXT NOT NULL,
    "siteKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "rorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'candidate',
    "notes" TEXT NOT NULL DEFAULT '',
    "studyKeys" TEXT[],
    "studies" INTEGER NOT NULL,
    "recruiting" INTEGER NOT NULL,
    "papers" INTEGER,
    "addedBy" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteShortlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteShortlistEntry_shortlistId_siteKey_key" ON "SiteShortlistEntry"("shortlistId", "siteKey");

-- AddForeignKey
ALTER TABLE "SiteShortlist" ADD CONSTRAINT "SiteShortlist_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteShortlistEntry" ADD CONSTRAINT "SiteShortlistEntry_shortlistId_fkey" FOREIGN KEY ("shortlistId") REFERENCES "SiteShortlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

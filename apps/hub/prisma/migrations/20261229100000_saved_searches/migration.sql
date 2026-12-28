-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "customer" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearchVersion" (
    "id" TEXT NOT NULL,
    "searchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "query" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'results',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error" TEXT NOT NULL DEFAULT '',
    "snapshot" JSONB,
    "summary" JSONB,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearchVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearchComment" (
    "id" TEXT NOT NULL,
    "searchId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "author" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearchComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearchMember" (
    "searchId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "SavedSearchMember_pkey" PRIMARY KEY ("searchId","username")
);

-- CreateTable
CREATE TABLE "SavedSearchLink" (
    "id" TEXT NOT NULL,
    "searchId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "forName" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "SavedSearchLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearchView" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT NOT NULL,

    CONSTRAINT "SavedSearchView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedSearch_createdBy_idx" ON "SavedSearch"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "SavedSearchVersion_searchId_number_key" ON "SavedSearchVersion"("searchId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "SavedSearchLink_tokenHash_key" ON "SavedSearchLink"("tokenHash");

-- AddForeignKey
ALTER TABLE "SavedSearchVersion" ADD CONSTRAINT "SavedSearchVersion_searchId_fkey" FOREIGN KEY ("searchId") REFERENCES "SavedSearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchComment" ADD CONSTRAINT "SavedSearchComment_searchId_fkey" FOREIGN KEY ("searchId") REFERENCES "SavedSearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchMember" ADD CONSTRAINT "SavedSearchMember_searchId_fkey" FOREIGN KEY ("searchId") REFERENCES "SavedSearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchLink" ADD CONSTRAINT "SavedSearchLink_searchId_fkey" FOREIGN KEY ("searchId") REFERENCES "SavedSearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchView" ADD CONSTRAINT "SavedSearchView_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "SavedSearchLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

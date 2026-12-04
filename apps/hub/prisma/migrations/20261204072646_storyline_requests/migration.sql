-- CreateTable
CREATE TABLE "StorylineRequest" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "data" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "storylineId" TEXT,
    "reviewNote" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "StorylineRequest_pkey" PRIMARY KEY ("id")
);

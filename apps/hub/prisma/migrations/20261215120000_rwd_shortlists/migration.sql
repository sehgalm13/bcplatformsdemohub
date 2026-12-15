-- Real-world data institutions on Site Intelligence shortlists.
ALTER TABLE "SiteShortlist" ADD COLUMN "rwdSearch" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteShortlistEntry" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'registry';
ALTER TABLE "SiteShortlistEntry" ADD COLUMN "evidence" JSONB;

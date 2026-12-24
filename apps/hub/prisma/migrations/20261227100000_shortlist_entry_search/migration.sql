-- Each shortlist entry keeps the search it was added from, so adding sites from another search no longer
-- makes earlier entries look "no longer in the result". Existing entries take their shortlist's search.
ALTER TABLE "SiteShortlistEntry" ADD COLUMN "search" TEXT NOT NULL DEFAULT '';
UPDATE "SiteShortlistEntry" e SET "search" = CASE WHEN e."kind" = 'rwd' THEN s."rwdSearch" ELSE s."search" END
FROM "SiteShortlist" s WHERE s."id" = e."shortlistId";

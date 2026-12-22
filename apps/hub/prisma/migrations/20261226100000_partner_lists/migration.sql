-- Which BC Platforms list a data partner came from in the latest upload: "direct" (direct data partners), "network" (data networks), "" (added by hand)
ALTER TABLE "DataPartner" ADD COLUMN "list" TEXT NOT NULL DEFAULT '';

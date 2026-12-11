-- Primary-use roadmaps: status of the capabilities hospital systems will need to support.
ALTER TABLE "IntegrationRoadmap" ADD COLUMN "capabilities" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "capabilityNotes" JSONB NOT NULL DEFAULT '{}';

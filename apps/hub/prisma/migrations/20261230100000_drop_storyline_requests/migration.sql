-- The storyline request form was removed (29 December 2026). The table goes only when it is empty, so no request is ever lost.
DO $$
BEGIN
  IF to_regclass('"StorylineRequest"') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "StorylineRequest") THEN
    DROP TABLE "StorylineRequest";
  END IF;
END $$;

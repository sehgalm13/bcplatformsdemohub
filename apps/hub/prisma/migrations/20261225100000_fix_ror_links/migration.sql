-- Institution candidates kept before this fix had their ROR link written twice
-- ("https://ror.org/https://ror.org/0abc"), which opened "page not found". Keep one prefix.
UPDATE "FeasibilityCandidate"
SET "data" = jsonb_set("data"::jsonb, '{url}', to_jsonb(regexp_replace("data"->>'url', '^(https://ror\.org/)+', 'https://ror.org/')))
WHERE "data"->>'url' LIKE 'https://ror.org/https://ror.org/%';

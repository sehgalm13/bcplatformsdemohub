-- Packs every synthetic patient of a Synthea OMOP database (made with ETL-Synthea) into one small file for the
-- BC Platforms Demo Hub (Admin uploads, "Synthetic patients"). For Synthea patients only, never for real ones.
-- It only reads and changes nothing. Left out: names, addresses, birthdays (only the year is kept), original patient
-- numbers, race, ethnicity, insurers, costs, device serial numbers, social findings and questionnaires.
-- In pgAdmin: Query Tool on the OMOP database, open or paste this, press F5, then "Save results to file" (F8).

SELECT set_config('search_path', (
  SELECT string_agg(quote_ident(s), ', ' ORDER BY rows DESC) || ', public'
  FROM (SELECT n.nspname AS s, max(CASE WHEN c.relname = 'condition_occurrence' THEN c.reltuples ELSE -1 END) AS rows
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relname IN ('condition_occurrence', 'concept') AND c.relkind IN ('r', 'p', 'v', 'm')
         GROUP BY n.nspname) x), false);

WITH patients AS (
  SELECT p.person_id, row_number() OVER (ORDER BY p.person_id) AS patient, p.gender_concept_id, p.year_of_birth,
         (SELECT min(d.death_date) FROM death d WHERE d.person_id = p.person_id) AS died,
         (SELECT min(o.observation_period_start_date) FROM observation_period o WHERE o.person_id = p.person_id) AS seen_from,
         (SELECT max(o.observation_period_end_date) FROM observation_period o WHERE o.person_id = p.person_id) AS seen_to
    FROM person p
),
events AS (
  SELECT person_id, 'condition' AS tbl, condition_start_date AS d1, condition_end_date AS d2, condition_concept_id AS cid, condition_source_concept_id AS sid, NULL::numeric AS num, NULL::bigint AS vid, NULL::bigint AS uid, NULL::text AS txt, NULL::text AS utx FROM condition_occurrence
  UNION ALL SELECT person_id, 'drug', drug_exposure_start_date, drug_exposure_end_date, drug_concept_id, drug_source_concept_id, NULL, NULL, NULL, NULL, NULL FROM drug_exposure
  UNION ALL SELECT person_id, 'measurement', measurement_date, NULL, measurement_concept_id, measurement_source_concept_id, value_as_number::numeric, value_as_concept_id, unit_concept_id, CASE WHEN value_as_number IS NULL AND coalesce(value_as_concept_id, 0) = 0 THEN value_source_value::text END, unit_source_value::text FROM measurement
  UNION ALL SELECT person_id, 'observation', observation_date, NULL, observation_concept_id, observation_source_concept_id, value_as_number::numeric, value_as_concept_id, unit_concept_id, CASE WHEN value_as_number IS NULL AND coalesce(value_as_concept_id, 0) = 0 THEN coalesce(value_as_string::text, to_jsonb(o) ->> 'value_source_value') END, unit_source_value::text FROM observation o
  UNION ALL SELECT person_id, 'procedure', procedure_date, NULL, procedure_concept_id, procedure_source_concept_id, NULL, NULL, NULL, NULL, NULL FROM procedure_occurrence
  UNION ALL SELECT person_id, 'device', device_exposure_start_date, device_exposure_end_date, device_concept_id, device_source_concept_id, NULL, NULL, NULL, NULL, NULL FROM device_exposure
  UNION ALL SELECT person_id, 'visit', visit_start_date, visit_end_date, visit_concept_id, NULL, NULL, NULL, NULL, NULL, NULL FROM visit_occurrence
),
-- Nothing social is taken; a word such as "stress" in "stress test" is medical.
words AS (SELECT '\m(social|violence|abused?|misuses?|substance use|drug use|alcohol use|alcohol drinking|homeless\w*|housing|prison|jail|refugee|\w*employ\w*|labor force|\w*education|educated|criminal\w*|risk activity|veteran|armed forces|military|migrant|farm work|income|stress|partner|insurance|language|race|hispanic|ethnic\w*|address|transport\w*|unable to get|emotionally safe|living or staying|see or talk to people|PRAPARE|HARK|DAST-10|AUDIT-C|medication review due|QALY|DALY|QOLS)\M'::text AS social, '(stress test|abuse-deterrent)'::text AS medical),
-- Each kind of record once, and whether it is taken.
kinds AS (
  SELECT e.tbl, e.cid, e.sid, count(*) AS n, count(DISTINCT e.person_id) AS people, max(coalesce(c.concept_name, 'code ' || e.cid)) AS name,
         e.tbl = 'drug' OR NOT (coalesce(max(c.concept_name), '') || ' ' || coalesce(max(s.concept_name), '') ~* (SELECT social FROM words)
                                AND coalesce(max(c.concept_name), '') !~* (SELECT medical FROM words)) AS taken
    FROM events e LEFT JOIN concept c ON c.concept_id = e.cid LEFT JOIN concept s ON s.concept_id = e.sid
   GROUP BY e.tbl, e.cid, e.sid
),
taken AS (
  SELECT p.patient, e.* FROM events e JOIN patients p USING (person_id)
    JOIN kinds k ON k.tbl = e.tbl AND k.cid = e.cid AND k.sid IS NOT DISTINCT FROM e.sid
   WHERE k.taken
),
used AS (
  SELECT cid AS id FROM taken UNION SELECT sid FROM taken UNION SELECT vid FROM taken UNION SELECT uid FROM taken UNION SELECT gender_concept_id FROM patients
),
icd AS (
  -- ICD-10 codes the vocabulary maps to each diagnosis, the most general ones first.
  SELECT r.concept_id_1 AS cid, i.vocabulary_id, i.concept_code, i.concept_name,
         row_number() OVER (PARTITION BY r.concept_id_1 ORDER BY (i.vocabulary_id = 'ICD10') DESC, length(i.concept_code), i.concept_code) AS k
    FROM concept_relationship r JOIN concept i ON i.concept_id = r.concept_id_2 AND i.vocabulary_id IN ('ICD10', 'ICD10CM')
   WHERE r.relationship_id = 'Mapped from' AND r.invalid_reason IS NULL
     AND r.concept_id_1 IN (SELECT cid FROM taken WHERE tbl = 'condition')
),
-- Synthea's own tables, when they are still in this database: what the conversion has no place for (what a medicine was given
-- for, reactions, care plans, stays, imaging) and what it dropped because it knew no standard code. Read through query_to_xml, so
-- that the query also runs without them. Only the columns named here are read: never names, addresses or numbers of people.
original AS (
  SELECT n.nspname AS s FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE c.relkind IN ('r', 'p') AND c.relname IN ('careplans', 'immunizations', 'allergies', 'encounters', 'imaging_studies', 'conditions', 'medications', 'procedures', 'devices', 'observations')
   GROUP BY n.nspname HAVING count(*) = 10 ORDER BY sum(c.reltuples) DESC LIMIT 1
),
extra AS (
  SELECT x.kind, x.person_id, x.data
    FROM original o, LATERAL xmltable('/table/row' PASSING query_to_xml(format($q$
      WITH known AS (
        SELECT condition_source_value AS code FROM condition_occurrence UNION SELECT drug_source_value FROM drug_exposure UNION SELECT measurement_source_value FROM measurement
        UNION SELECT observation_source_value FROM observation UNION SELECT procedure_source_value FROM procedure_occurrence UNION SELECT device_source_value FROM device_exposure
      ),
      rows AS (
        SELECT 'vaccination' AS kind, patient, "date"::date AS d1, NULL::date AS d2, ARRAY[code, description] AS f FROM %1$I.immunizations
        UNION ALL SELECT 'allergy', patient, "start"::date, stop::date, ARRAY[code, description, "type", category, description1, severity1, description2, severity2] FROM %1$I.allergies
        UNION ALL SELECT 'care plan', patient, "start"::date, stop::date, ARRAY[code, description, reasondescription] FROM %1$I.careplans
        UNION ALL SELECT DISTINCT 'medicine for', patient, NULL::date, NULL::date, ARRAY[code, reasoncode, reasondescription] FROM %1$I.medications WHERE coalesce(reasoncode, '') <> ''
        UNION ALL SELECT DISTINCT 'procedure for', patient, NULL::date, NULL::date, ARRAY[code, reasoncode, reasondescription] FROM %1$I.procedures WHERE coalesce(reasoncode, '') <> ''
        UNION ALL SELECT 'stay', patient, "start"::date, stop::date, ARRAY[encounterclass, description, reasondescription] FROM %1$I.encounters WHERE lower(encounterclass) IN ('inpatient', 'emergency', 'hospice', 'snf')
        UNION ALL SELECT DISTINCT 'imaging', patient, "date"::date, NULL::date, ARRAY[modality_code, modality_description, bodysite_description] FROM %1$I.imaging_studies
        UNION ALL SELECT 'dropped condition', patient, "start"::date, stop::date, ARRAY[code, description] FROM %1$I.conditions WHERE code NOT IN (SELECT code FROM known WHERE code IS NOT NULL)
        UNION ALL SELECT 'dropped medicine', patient, "start"::date, stop::date, ARRAY[code, description] FROM %1$I.medications WHERE code NOT IN (SELECT code FROM known WHERE code IS NOT NULL)
        UNION ALL SELECT 'dropped procedure', patient, "start"::date, stop::date, ARRAY[code, description] FROM %1$I.procedures WHERE code NOT IN (SELECT code FROM known WHERE code IS NOT NULL)
        UNION ALL SELECT 'dropped device', patient, "start"::date, stop::date, ARRAY[code, description] FROM %1$I.devices WHERE code NOT IN (SELECT code FROM known WHERE code IS NOT NULL)
        UNION ALL SELECT 'dropped result', patient, "date"::date, NULL::date, ARRAY[code, description, value, units] FROM %1$I.observations WHERE code NOT IN (SELECT code FROM known WHERE code IS NOT NULL)
      )
      SELECT r.kind, p.person_id, count(*) AS n,
             string_agg(concat_ws('|', coalesce(to_char(d1, 'YYYYMMDD'), ''), coalesce(to_char(d2, 'YYYYMMDD'), ''),
               array_to_string(ARRAY(SELECT left(regexp_replace(coalesce(v, ''), '[|;[:cntrl:]]+', ' ', 'g'), 200) FROM unnest(f) v), '|')), ';' ORDER BY d1, f) AS data
        FROM rows r JOIN person p ON p.person_source_value = r.patient
       WHERE NOT (array_to_string(f, ' ', '') ~* %2$L AND array_to_string(f, ' ', '') !~* %3$L)
       GROUP BY r.kind, p.person_id $q$, o.s, (SELECT social FROM words), (SELECT medical FROM words)), true, false, '')
    COLUMNS kind text, person_id bigint, data text) x
),
result AS (
  SELECT 1 AS part, 'info' AS kind, NULL::bigint AS patient, 'demo-hub-patients-2' AS name, (SELECT count(*) FROM patients) AS n,
         'vocabulary ' || coalesce((SELECT max(vocabulary_version) FROM vocabulary WHERE vocabulary_id = 'None'), '?') || '; exported ' || current_date AS data
  UNION ALL
  SELECT 2, 'concept', NULL, c.vocabulary_id, c.concept_id, coalesce(c.domain_id, '') || '|' || c.concept_code || '|' || replace(c.concept_name, '|', '/')
    FROM concept c JOIN used u ON u.id = c.concept_id WHERE c.concept_id <> 0
  UNION ALL
  SELECT 3, 'icd10', NULL, vocabulary_id, cid, concept_code || '|' || replace(concept_name, '|', '/') FROM icd WHERE k <= 6
  UNION ALL
  SELECT 4, 'left out', NULL, tbl, sum(n)::bigint, max(people) || '|' || name FROM kinds WHERE NOT taken GROUP BY tbl, name
  UNION ALL
  SELECT 5, 'patient', patient, 'person', NULL,
         concat_ws('|', gender_concept_id, year_of_birth, coalesce(to_char(died, 'YYYYMMDD'), ''), coalesce(to_char(seen_from, 'YYYYMMDD'), ''), coalesce(to_char(seen_to, 'YYYYMMDD'), ''))
    FROM patients
  UNION ALL
  -- One line per patient and kind: records with ";" between them, each: start, end, concept, source concept, number, value concept, unit, text.
  SELECT 6, 'records', patient, tbl, count(*),
         string_agg(rtrim(concat_ws(',', to_char(d1, 'YYYYMMDD'), CASE WHEN d2 IS NULL OR d2 = d1 THEN '' ELSE to_char(d2, 'YYYYMMDD') END, cid::text,
           CASE WHEN coalesce(sid, 0) IN (0, cid) THEN '' ELSE sid::text END, coalesce(trim_scale(round(num, 3))::text, ''),
           CASE WHEN coalesce(vid, 0) = 0 THEN '' ELSE vid::text END, CASE WHEN coalesce(uid, 0) <> 0 THEN uid::text WHEN num IS NOT NULL AND utx ~ '\w' THEN '~' || regexp_replace(utx, '[,;|~\s]+', ' ', 'g') ELSE '' END,
           coalesce(left(regexp_replace(txt, '[,;|\s]+', ' ', 'g'), 80), '')), ','), ';' ORDER BY d1, cid, num)
    FROM taken GROUP BY patient, tbl
  UNION ALL
  -- From Synthea's own tables: records with ";" between them, each: start | end | code | description | ...
  SELECT 7, 'original', p.patient, x.kind, NULL, x.data FROM extra x JOIN patients p USING (person_id)
)
SELECT kind, patient, name, n, data FROM result ORDER BY part, patient, name, n, data;

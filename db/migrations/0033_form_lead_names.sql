-- Up Migration
--
-- Names for form leads that came in without one (data repair only; no
-- schema change).
--
-- A form built in the CRM filled the person's name only from a field
-- mapped to "Name" (or First / Last name). A short text question such as
-- "Full name" was not mapped by itself, so those submissions stored no
-- name: the lead had none, the new contact was named after its phone
-- number, and the deal's title was the phone number.
--
-- New submissions now find that question by its label
-- (src/lib/forms/name-detect.ts). This applies the same rules once to the
-- stored submissions:
--
--   * only responses with no name, whose form snapshot maps no field to
--     name / first_name / last_name (and whose form has no name override
--     in settings.collect_contact);
--   * the first short-text question labelled like the person's name
--     ("Name", "Full name", "Your name", "Applicant name" …, never
--     "Company name", "Father's name", "School name" …), else "First
--     name" + "Last name";
--   * the answer must look like a name (a letter, 2-100 characters, no @,
--     no long number, at most 6 words).
--
-- Then, for each such response:
--   form_responses.name   the name
--   meta_leads.full_name  only if still empty
--   contacts.name         only if empty or just the phone number
--   deals.title           the phone number (or email) in the title becomes
--                         the name; any other title is left alone

CREATE TEMP TABLE form_name_fix ON COMMIT DROP AS
WITH fields AS (
  SELECT
    r.id AS response_id,
    s.ord AS sord,
    f.ord AS ford,
    btrim(r.answers ->> (f.value ->> 'id')) AS answer,
    btrim(regexp_replace(
      regexp_replace(
        regexp_replace(lower(coalesce(f.value ->> 'label', '')), '[''’]s\y', '', 'g'),
        '[^[:alpha:][:space:]]', ' ', 'g'),
      '\s+', ' ', 'g')) AS words
  FROM public.form_responses r
  JOIN public.forms fm ON fm.id = r.form_id AND fm.account_id = r.account_id
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(r.schema_snapshot -> 'sections') = 'array' THEN r.schema_snapshot -> 'sections' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS s(value, ord)
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(s.value -> 'fields') = 'array' THEN s.value -> 'fields' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS f(value, ord)
  WHERE (r.name IS NULL OR btrim(r.name) = '')
    AND jsonb_typeof(r.answers) = 'object'
    AND coalesce(fm.settings -> 'collect_contact' ->> 'name', '') = ''
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(r.schema_snapshot -> 'sections') = 'array' THEN r.schema_snapshot -> 'sections' ELSE '[]'::jsonb END
      ) s2
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s2 -> 'fields') = 'array' THEN s2 -> 'fields' ELSE '[]'::jsonb END
      ) f2
      WHERE f2 ->> 'maps_to' IN ('name', 'first_name', 'last_name')
    )
    AND f.value ->> 'type' = 'short_text'
    AND (f.value -> 'maps_to' IS NULL OR f.value -> 'maps_to' = 'null'::jsonb)
),
parts AS (
  SELECT
    response_id, sord, ford, answer,
    CASE
      WHEN words ~ '\y(company|business|organi[sz]ation|org|firm|brand|shop|store|employer|school|college|university|institute|institution|course|program|programme|product|project|event|file|user|username|nick|nickname|pet|father|mother|parent|parents|guardian|spouse|husband|wife|nominee|reference|referee|referrer|referral|referred|emergency|hotel|hospital|clinic|doctor|bank|account|branch|city|town|village|district|state|country|street|road|building|area|team|group|job|position|role|designation|middle|domain|website|page|channel|campaign|plan|package|vehicle|car|model|property)\y' THEN NULL
      WHEN words ~ '\y(first|given|fore)\s*name\y' OR words ~ '\yfirstname\y' THEN 'first'
      WHEN words ~ '\y(last|family|sur)\s*name\y' OR words ~ '\y(lastname|surname)\y' THEN 'last'
      WHEN words ~ '\y(name|fullname|naam|nombre|nome)\y' THEN 'name'
    END AS part
  FROM fields
  WHERE answer IS NOT NULL
    AND char_length(answer) BETWEEN 2 AND 100
    AND answer ~ '[[:alpha:]]'
    AND position('@' in answer) = 0
    AND answer !~ '[0-9]{4,}'
    AND array_length(regexp_split_to_array(answer, '\s+'), 1) <= 6
),
firsts AS (
  SELECT DISTINCT ON (response_id, part) response_id, part, answer
  FROM parts
  WHERE part IS NOT NULL
  ORDER BY response_id, part, sord, ford
),
named AS (
  SELECT
    response_id,
    left(coalesce(
      max(answer) FILTER (WHERE part = 'name'),
      nullif(concat_ws(' ', max(answer) FILTER (WHERE part = 'first'), max(answer) FILTER (WHERE part = 'last')), '')
    ), 200) AS name
  FROM firsts
  GROUP BY response_id
)
SELECT r.id, r.account_id, r.lead_id, r.contact_id, r.phone, r.email, n.name
FROM named n
JOIN public.form_responses r ON r.id = n.response_id
WHERE n.name IS NOT NULL;

UPDATE public.form_responses r
SET name = x.name
FROM form_name_fix x
WHERE r.id = x.id AND r.account_id = x.account_id;

UPDATE public.meta_leads l
SET full_name = x.name
FROM form_name_fix x
WHERE l.id = x.lead_id AND l.account_id = x.account_id
  AND (l.full_name IS NULL OR btrim(l.full_name) = '');

-- A contact named after its own number (only digits and phone punctuation).
UPDATE public.contacts c
SET name = x.name
FROM form_name_fix x
WHERE c.id = x.contact_id AND c.account_id = x.account_id
  AND (
    c.name IS NULL OR btrim(c.name) = ''
    OR (btrim(c.name) ~ '^[0-9\s()+.-]+$' AND char_length(regexp_replace(c.name, '[^0-9]', '', 'g')) >= 6)
  );

UPDATE public.deals d
SET title = left(CASE
    WHEN x.phone IS NOT NULL AND position(x.phone in d.title) > 0 THEN replace(d.title, x.phone, x.name)
    ELSE replace(d.title, x.email, x.name)
  END, 200)
FROM form_name_fix x
WHERE d.lead_id = x.lead_id AND d.account_id = x.account_id
  AND (
    (x.phone IS NOT NULL AND position(x.phone in d.title) > 0)
    OR (x.phone IS NULL AND x.email IS NOT NULL AND position(x.email in d.title) > 0)
  );

-- Down Migration

-- Data repair only: the names it filled in are kept.
SELECT 1;

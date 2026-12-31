-- Which countries a quiz question or a Whose Eyes? person is for, by its id, for what ships with
-- the code and what admins add alike. No row means as it ships, or General (every country);
-- '[]' is General picked on purpose.
CREATE TABLE content_countries (
  item_id   TEXT PRIMARY KEY,
  scope     TEXT NOT NULL,     -- a quiz topic's id, or 'whose-eyes'
  countries TEXT NOT NULL,     -- JSON array of two-letter country codes
  set_at    INTEGER NOT NULL,
  set_by    TEXT               -- the user's id; null for the starting marks below
);
CREATE INDEX content_countries_scope ON content_countries (scope);

-- Everyone added to the Nigerian categories so far is for Nigeria until someone says otherwise.
INSERT INTO content_countries (item_id, scope, countries, set_at)
  SELECT 'whose-eyes-up-' || id, 'whose-eyes', '["NG"]', unixepoch() * 1000
    FROM whose_eyes_people
   WHERE topic IN ('nigerian-music', 'nigerian-politics', 'nollywood');

-- So are the questions admins added that name Nigeria. The questions that ship say so in their
-- own files (numbers up to 195), and everything in Nigerian culture counts as Nigeria's already.
INSERT INTO content_countries (item_id, scope, countries, set_at)
  SELECT id, category, '["NG"]', unixepoch() * 1000
    FROM custom_questions
   WHERE category NOT IN ('nigerian-culture', 'african-culture', 'bible', 'quran')
     AND CAST(substr(id, length(category) + 2) AS INTEGER) > 195
     AND (prompt LIKE '%nigeria%' OR prompt LIKE '%lagos%' OR prompt LIKE '%nollywood%'
          OR prompt LIKE '%naija%' OR prompt LIKE '%yoruba%' OR prompt LIKE '%igbo%'
          OR prompt LIKE '%hausa%' OR prompt LIKE '%super eagles%');

-- One set of categories for every country: Nigerian Music is now Music, Nollywood is Movies & TV
-- and Nigerian Politics is Politics (their ids stay), so the two made for people from elsewhere,
-- Int. Music and Hollywood, join them.
UPDATE whose_eyes_people SET topic = 'nigerian-music' WHERE topic = 'int-music';
UPDATE whose_eyes_people SET topic = 'nollywood' WHERE topic = 'international-movies';
UPDATE whose_eyes_photos SET topic = 'nigerian-music' WHERE topic = 'int-music';
UPDATE whose_eyes_photos SET topic = 'nollywood' WHERE topic = 'international-movies';
UPDATE whose_eyes_starters SET topic = 'nigerian-music' WHERE topic = 'int-music';
UPDATE whose_eyes_starters SET topic = 'nollywood' WHERE topic = 'international-movies';
DELETE FROM whose_eyes_categories
 WHERE id IN ('int-music', 'international-movies', 'nigerian-music', 'nollywood', 'nigerian-politics');

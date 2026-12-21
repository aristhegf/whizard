-- Speeds up per-category and per-difficulty queries when custom_questions scales to tens of thousands of rows.
CREATE INDEX IF NOT EXISTS custom_questions_cat_diff ON custom_questions (category, difficulty);

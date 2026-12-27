-- What each member of staff may do, as a JSON list of permission ids. NULL is the starting set,
-- which is what all staff could do before this.
ALTER TABLE users ADD COLUMN staff_can TEXT;

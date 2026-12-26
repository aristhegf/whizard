-- Staff: accounts that can add Whose Eyes? photos and look at the visitor analytics, and nothing
-- else in the admin pages. Kept apart from is_admin, so anything that asks for an admin turns
-- staff away without having to know about them.
ALTER TABLE users ADD COLUMN is_staff INTEGER NOT NULL DEFAULT 0;

-- What one person did, for counting the photos each member of staff added.
CREATE INDEX admin_log_user ON admin_log (user_id, action, at);

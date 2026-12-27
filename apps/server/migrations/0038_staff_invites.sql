-- Invites to join the staff, each a link that works once. Only the link's hash is kept, as with
-- sign-ins. The row, and the email address with it, goes when the invite is used, cancelled or
-- past its date.
CREATE TABLE staff_invites (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

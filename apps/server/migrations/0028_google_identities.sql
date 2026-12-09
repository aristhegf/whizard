-- A Google account linked to a Whizard account, as a way to sign in beside passkeys. It is found
-- by Google's stable `sub`, never by email: the email is kept only to show which Google account
-- is linked. One Google account per Whizard account, and one Whizard account per Google account.
CREATE TABLE google_identities (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  sub TEXT NOT NULL UNIQUE,
  email TEXT,
  linked_at INTEGER NOT NULL
);

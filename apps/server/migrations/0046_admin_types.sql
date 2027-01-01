-- What type of admin someone with is_staff is. NULL is anyone from before there were types: they
-- keep what staff_can says until a full admin picks a type for them.
ALTER TABLE users ADD COLUMN staff_type TEXT;

-- The type an invite gives. NULL is an invite sent before there were types.
ALTER TABLE staff_invites ADD COLUMN type TEXT;

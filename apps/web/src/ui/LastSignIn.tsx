import { loadLastSignIn } from "../storage";

const WITH = { passkey: " with a passkey", google: " with Google" };

/** Which account this device last used, and how, so nobody makes a second one by mistake. */
export function LastSignIn() {
  const last = loadLastSignIn();
  if (!last) return null;
  return (
    <p className="last-sign-in">
      Last time here, you were <strong>@{last.username}</strong>
      {last.how ? `, signed in${WITH[last.how]}` : ""}. Use the same way to get back to it.
    </p>
  );
}

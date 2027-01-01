import { useEffect, useRef, useState } from "react";
import {
  continueWithGoogle,
  passkeysSupported,
  quickSignUp,
  setGoogleNudge,
  signIn,
} from "../account";
import { useGoogleEnabled } from "../accountFields";
import { oldPasskeyLink } from "../moving";
import { linkTo, roomPath } from "../router";
import { loadLastSignIn } from "../storage";
import { GoogleButton } from "./GoogleButton";
import { Icon } from "./Icon";
import { LastSignIn } from "./LastSignIn";

/** The browsers inside social apps, where neither Google nor passkeys work. */
const insideAnotherApp = () =>
  /Instagram|FBAN|FBAV|musical_ly|BytedanceWebview|TikTok|Snapchat|Twitter/i.test(
    navigator.userAgent,
  );

/** On the results of someone's free game: the way on to the next one. */
export function SignInBar({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="sign-in-bar" role="status">
      <span>Sign in to play the next game</span>
      <button className="btn btn-gold btn-small" onClick={onSignIn}>
        Sign in
      </button>
    </div>
  );
}

/**
 * Signing in without leaving the room, for someone who has had the one game anyone can play
 * without an account. It asks whether they have an account before anything else, because "use your
 * fingerprint" alone reads as signing in even when it would make a second account.
 */
export function SignInDialog({
  code,
  nickname,
  onClose,
}: {
  code: string;
  nickname: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const google = useGoogleEnabled();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passkeys = passkeysSupported();
  const [last] = useState(loadLastSignIn);
  // Someone who has had an account on this device goes straight to signing in to it.
  const [hasAccount, setHasAccount] = useState(last !== null || !passkeys);
  const here = roomPath(code);
  const oldLink = oldPasskeyLink(here);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Once it works, the room notices the account and closes this.
  const run = async (how: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await how();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  };
  const create = async () => {
    await quickSignUp(nickname);
    // Their profile then suggests adding Google, as a second way in.
    if (google) setGoogleNudge(true);
  };
  const choose = (account: boolean) => {
    setError(null);
    setHasAccount(account);
  };

  const withPasskey = passkeys && (
    <button
      key="passkey"
      type="button"
      className={last?.how === "google" ? "btn btn-block" : "btn btn-gold btn-block"}
      disabled={busy}
      onClick={() => void run(signIn)}
    >
      {busy ? "Waiting for your passkey…" : "Sign in with your passkey"}
    </button>
  );
  const withGoogle = google && (
    <GoogleButton key="google" disabled={busy} onClick={() => continueWithGoogle("signin", here)}>
      Sign in with Google
    </GoogleButton>
  );

  return (
    <dialog
      ref={dialog}
      className="s-dialog sign-in-dialog"
      aria-labelledby="sign-in-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <button type="button" className="icon-btn sign-in-close" aria-label="Close" onClick={onClose}>
        <Icon name="close" size={18} />
      </button>
      <img src="/art/mascot/wave.webp" alt="" width={104} height={104} />
      <h2 id="sign-in-title">{last ? "Welcome back" : "Sign in to keep playing"}</h2>
      {last ? (
        <LastSignIn />
      ) : (
        <p>
          {hasAccount
            ? "Sign in the way you did before, and you’ll be right back in this room."
            : "Your first game was on us. Do you have a Whizard account? Either way, it’s free and you’ll be right back in this room."}
        </p>
      )}
      {insideAnotherApp() && (
        <p className="sign-in-note">
          You’re inside another app, which can’t see if you’re already signed in. Open this page in
          Chrome or Safari.
        </p>
      )}
      <div className="s-actions">
        {hasAccount ? (
          last?.how === "google" ? (
            [withGoogle, withPasskey]
          ) : (
            [withPasskey, withGoogle]
          )
        ) : (
          <>
            <button
              type="button"
              className="btn btn-gold btn-block"
              disabled={busy}
              onClick={() => void run(create)}
            >
              {busy ? "Waiting for your passkey…" : "I’m new, make my account"}
            </button>
            <button
              type="button"
              className="btn btn-block"
              disabled={busy}
              onClick={() => choose(true)}
            >
              I have an account
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {hasAccount ? (
        <p className="sign-in-terms">
          {oldLink && passkeys && (
            <>
              Joined before 27 December? <a href={oldLink}>Use your old passkey</a>.{" "}
            </>
          )}
          {passkeys && (
            <button
              type="button"
              className="link-btn"
              disabled={busy}
              onClick={() => choose(false)}
            >
              I don’t have an account
            </button>
          )}
        </p>
      ) : (
        <p className="sign-in-terms">
          A new account uses your face, fingerprint or PIN, with no password. Making one confirms
          you’re 13 or older and agree to the{" "}
          <a {...linkTo("/privacy")} target="_blank" rel="noreferrer">
            privacy policy
          </a>
          .
        </p>
      )}
    </dialog>
  );
}

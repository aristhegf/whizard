import { useEffect, useRef, useState } from "react";
import { continueWithGoogle, passkeysSupported, quickSignUp, signIn } from "../account";
import { useGoogleEnabled } from "../accountFields";
import { linkTo, roomPath } from "../router";
import { GoogleButton } from "./GoogleButton";
import { Icon } from "./Icon";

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
 * without an account. A passkey does it here; Google goes away and comes back to this room.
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
      <h2 id="sign-in-title">Sign in to keep playing</h2>
      <p>
        Your first game was on us. Sign in, it’s free, and you’ll be right back in this room with
        your name, avatar and scores.
      </p>
      {insideAnotherApp() && (
        <p className="sign-in-note">
          Signing in may not work inside this app. Open this page in Chrome or Safari first.
        </p>
      )}
      <div className="s-actions">
        {google && (
          <GoogleButton
            disabled={busy}
            onClick={() => continueWithGoogle("signin", roomPath(code))}
          >
            Continue with Google
          </GoogleButton>
        )}
        {passkeys && (
          <>
            <button
              type="button"
              className="btn btn-gold btn-block"
              disabled={busy}
              onClick={() => void run(() => quickSignUp(nickname))}
            >
              {busy ? "Waiting for your passkey…" : "Use your face, fingerprint or PIN"}
            </button>
            <button
              type="button"
              className="btn btn-block"
              disabled={busy}
              onClick={() => void run(signIn)}
            >
              I already have a passkey
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      <p className="sign-in-terms">
        New here? Continuing creates your account, and confirms you’re 13 or older and agree to the{" "}
        <a {...linkTo("/privacy")} target="_blank" rel="noreferrer">
          privacy policy
        </a>
        .{" "}
        <a {...linkTo(`/account?next=${encodeURIComponent(roomPath(code))}`)}>
          More ways to sign in
        </a>
      </p>
    </dialog>
  );
}

import type { AccountUser } from "@whizard/protocol";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "../account";
import { setReduceMotion, usePrefersStill } from "../display";
import {
  REVEAL_CHOICES,
  setRevealEachRound,
  useRevealEachRound,
} from "../games/whoseEyes/revealSetting";
import { linkTo } from "../router";
import { play, setMusicEnabled, setMuted, useMusicEnabled, useMuted } from "../sounds";
import { Icon, type IconName } from "./Icon";
import {
  AFTER_ANSWER_CHOICES,
  EXPLANATION_CHOICES,
  Segmented,
  Switch,
  useAccountSetting,
} from "./SettingControls";

/**
 * Sound, display and when Whose Eyes? shows its answers for everyone, remembered on this device. Signed-in players also choose how
 * quiz answers are shown, saved to their account.
 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const muted = useMuted();
  const music = useMusicEnabled();
  const reduceMotion = usePrefersStill();
  const revealEachRound = useRevealEachRound();
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const signIn = linkTo("/account");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="app-dialog settings-dialog"
      aria-labelledby="settings-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A tap on the dimmed backdrop closes it.
        if (event.target === dialog.current) onClose();
      }}
    >
      <header className="settings-head">
        <h2 id="settings-dialog-title" className="settings-title">
          Settings
        </h2>
        <button
          type="button"
          className="icon-btn settings-close"
          aria-label="Close"
          onClick={onClose}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <section className="settings-card" aria-labelledby="sound-display-title">
        <h3 id="sound-display-title" className="settings-group">
          Audio &amp; Display
        </h3>
        <div className="settings-rows">
          <Toggle
            id="setting-sound"
            icon={muted ? "muted" : "sound"}
            label="Sound"
            checked={!muted}
            onChange={(on) => setMuted(!on)}
          />
          <Toggle
            id="setting-music"
            icon="sound"
            label="Music"
            checked={music && !muted}
            onChange={(on) => {
              if (on && muted) setMuted(false);
              setMusicEnabled(on);
            }}
          />
          <Toggle
            id="setting-reduce-motion"
            icon="bolt"
            label="Reduce animations"
            checked={reduceMotion}
            onChange={setReduceMotion}
          />
        </div>
      </section>
      <section className="settings-card" aria-labelledby="game-settings-title">
        <h3 id="game-settings-title" className="settings-group">
          Quiz
        </h3>
        {user ? (
          <div className="settings-rows">
            <GameSettings user={user} />
          </div>
        ) : (
          <p className="muted small settings-note">
            <a
              {...signIn}
              onClick={(event) => {
                onClose();
                signIn.onClick(event);
              }}
            >
              Sign in
            </a>{" "}
            for quiz pacing &amp; explanations.
          </p>
        )}
      </section>
      <section className="settings-card" aria-labelledby="eyes-settings-title">
        <h3 id="eyes-settings-title" className="settings-group">
          Whose Eyes?
        </h3>
        <div className="settings-rows">
          <Choice
            id="setting-eyes-answers"
            label="Show answers"
            options={REVEAL_CHOICES}
            value={revealEachRound}
            disabled={false}
            onPick={setRevealEachRound}
          />
        </div>
      </section>
      <div className="dialog-actions">
        <button className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}

/** Saved to the account, so they follow the player to every device. */
function GameSettings({ user }: { user: AccountUser }) {
  const { busy, save } = useAccountSetting();
  return (
    <>
      <Choice
        id="setting-explanations"
        label="Explanations"
        options={EXPLANATION_CHOICES}
        value={user.showExplanations}
        disabled={busy}
        onPick={(value) => save({ showExplanations: value })}
      />
      <Choice
        id="setting-pause"
        label="After answer"
        options={AFTER_ANSWER_CHOICES}
        value={user.pauseAfterAnswer}
        disabled={busy}
        onPick={(value) => save({ pauseAfterAnswer: value })}
      />
    </>
  );
}

function Choice({
  id,
  label,
  options,
  value,
  disabled,
  onPick,
}: {
  id: string;
  label: string;
  options: readonly (readonly [string, boolean])[];
  value: boolean;
  disabled: boolean;
  onPick: (value: boolean) => void;
}) {
  return (
    <div className="settings-choice">
      <span className="toggle-text" id={`${id}-label`}>
        {label}
      </span>
      <Segmented
        labelledBy={`${id}-label`}
        options={options}
        value={value}
        disabled={disabled}
        onPick={onPick}
      />
    </div>
  );
}

function Toggle({
  id,
  icon,
  label,
  checked,
  onChange,
}: {
  id: string;
  icon: IconName;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="setting-row toggle-row">
      <Icon name={icon} size={17} />
      <span className="toggle-text" id={`${id}-label`}>
        {label}
      </span>
      <Switch checked={checked} onChange={onChange} labelledBy={`${id}-label`} />
    </div>
  );
}

/** Focused Sound & Music popup opened by the in-room Speaker prop. */
export function AudioDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const muted = useMuted();
  const music = useMusicEnabled();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="app-dialog settings-dialog audio-dialog"
      aria-labelledby="audio-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <header className="settings-head">
        <h2 id="audio-dialog-title" className="settings-title">
          Sound &amp; Music
        </h2>
        <button
          type="button"
          className="icon-btn settings-close"
          aria-label="Close"
          onClick={() => {
            play("pop");
            onClose();
          }}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <section className="settings-card" aria-labelledby="audio-controls-title">
        <h3 id="audio-controls-title" className="settings-group">
          Room Audio
        </h3>
        <div className="settings-rows">
          <Toggle
            id="audio-sound"
            icon={muted ? "muted" : "sound"}
            label="Sound effects"
            checked={!muted}
            onChange={(on) => {
              setMuted(!on);
              if (on) play("pop");
            }}
          />
          <Toggle
            id="audio-music"
            icon="music"
            label="Background music"
            checked={music && !muted}
            onChange={(on) => {
              if (on && muted) setMuted(false);
              setMusicEnabled(on);
              if (on) play("pop");
            }}
          />
        </div>
      </section>
      <div className="dialog-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            play("pop");
            onClose();
          }}
        >
          Done
        </button>
      </div>
    </dialog>
  );
}

/** Opens the settings from the room's bar. `iconOnly` is the bare gear, for the game screens. */
export function SettingsButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {iconOnly ? (
        <button className="icon-btn" aria-label="Settings" onClick={() => setOpen(true)}>
          <Icon name="settings" size={22} />
        </button>
      ) : (
        <button className="bar-btn" onClick={() => setOpen(true)}>
          <Icon name="settings" size={20} />
          <span>Settings</span>
        </button>
      )}
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

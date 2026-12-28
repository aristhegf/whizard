import {
  ELIMINATION_MIN_PLAYERS,
  PRO_CUSTOM_ROUNDS_MAX,
  PRO_CUSTOM_ROUNDS_MIN,
  plannedItems,
  roundCount,
} from "@whizard/game-core";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAccount } from "../account";
import { Icon } from "../ui/Icon";
import { ProCheckoutDialog } from "../ui/ProGate";
import { SettingRow, SettingSelect, type SettingOption } from "../ui/SettingSelect";

/**
 * The rows every game's settings are made of, in the lobby's Room Settings list. Each game only
 * hands over its choices, so the rows read, sit and look the same in every game: Game Mode,
 * Level, then the game's own (the jigsaw's picture), Length, Time, and last the room's rows.
 * A row a game doesn't have is left out rather than moved. Choices are just their names; the one
 * (i) is on Game Mode, where the modes really differ.
 */

interface Choice<V extends string> {
  value: V;
  label: string;
}

export interface Mode<M extends string> {
  id: M;
  name: string;
  description: string;
}

/** How long an Elimination game will be with this group, for the Game Mode (i). */
export function eliminationLength(players: number, perRound: number | null, noun: string): string {
  const group = Math.max(players, ELIMINATION_MIN_PLAYERS);
  const rounds = roundCount(group);
  const knockOuts = `${rounds} knock-out ${rounds === 1 ? "round" : "rounds"} and the final`;
  return perRound === null
    ? `With ${group} players that’s ${knockOuts}.`
    : `With ${group} players that’s ${knockOuts}: ${plannedItems(group, perRound)} ${noun} in all.`;
}

export function ModeRow<M extends string>({
  modes,
  value,
  extra,
  label = "Game Mode",
  id = "game-mode",
  editable,
  onChange,
}: {
  modes: readonly Mode<M>[];
  value: M;
  /** "Game Mode", or a game's own kind of choice between ways to play ("Clues"). */
  label?: string;
  id?: string;
  /** Said after the mode's description, as how long an Elimination game will be. */
  extra?: string | null;
  editable: boolean;
  onChange: (mode: M) => void;
}) {
  const description = modes.find((m) => m.id === value)?.description;
  return (
    <SettingRow
      icon="games"
      id={id}
      label={label}
      hint={extra ? `${description} ${extra}` : description}
    >
      <SettingSelect
        id={id}
        label={label}
        value={value}
        disabled={!editable}
        options={modes.map((m) => ({ value: m.id, label: m.name }))}
        onChange={(next) => onChange(next as M)}
      />
    </SettingRow>
  );
}

export function LevelRow<L extends string>({
  choices,
  value,
  label = "Level",
  hint,
  editable,
  onChange,
}: {
  choices: readonly Choice<L>[];
  value: L;
  label?: string;
  hint?: string;
  editable: boolean;
  onChange: (level: L) => void;
}) {
  return (
    <SettingRow icon="trophy" id="level" label={label} hint={hint}>
      <SettingSelect
        id="level"
        label={label}
        value={value}
        disabled={!editable}
        options={[...choices]}
        onChange={(next) => onChange(next as L)}
      />
    </SettingRow>
  );
}

const CUSTOM_VALUE = "__custom__";

/** How many questions, words or grids: "Questions", or "Questions per round" in Elimination. */
export function LengthRow({
  label,
  value,
  counts,
  editable,
  allowCustom = true,
  onChange,
}: {
  label: string;
  value: number;
  counts: readonly number[];
  editable: boolean;
  allowCustom?: boolean;
  onChange: (count: number) => void;
}) {
  const account = useAccount();
  const isPro = account.status === "ready" && Boolean(account.user?.isPro);
  const isCustomActive = !counts.includes(value);
  const [editingCustom, setEditingCustom] = useState(false);
  const [draft, setDraft] = useState(() => String(isCustomActive ? value : 50));
  const [showProModal, setShowProModal] = useState(false);

  const options: SettingOption[] = counts.map((n) => ({ value: String(n), label: String(n) }));
  if (allowCustom) {
    options.push(
      isPro
        ? {
            value: CUSTOM_VALUE,
            label: isCustomActive ? `Custom (${value})` : "Custom",
            alwaysFire: true,
          }
        : {
            value: CUSTOM_VALUE,
            label: "Custom",
            locked: true,
          },
    );
  }

  const handleSelect = (next: string) => {
    if (next === CUSTOM_VALUE) {
      if (!isPro) {
        setShowProModal(true);
        return;
      }
      setDraft(String(isCustomActive ? value : 50));
      setEditingCustom(true);
      return;
    }
    setEditingCustom(false);
    onChange(Number(next));
  };

  const applyCustom = (event: FormEvent) => {
    event.preventDefault();
    const parsed = Math.round(Number(draft));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(PRO_CUSTOM_ROUNDS_MAX, Math.max(PRO_CUSTOM_ROUNDS_MIN, parsed));
    onChange(clamped);
    setEditingCustom(false);
  };

  return (
    <>
      <SettingRow icon="copy" id="length" label={label}>
        <SettingSelect
          id="length"
          label={label}
          value={isCustomActive && isPro ? CUSTOM_VALUE : String(value)}
          disabled={!editable}
          options={options}
          onChange={handleSelect}
        />
      </SettingRow>
      {editable && isPro && editingCustom && (
        <form className="custom-rounds-bar" onSubmit={applyCustom}>
          <label className="sr-only" htmlFor="custom-rounds-input">
            Custom {label.toLowerCase()} ({PRO_CUSTOM_ROUNDS_MIN} to {PRO_CUSTOM_ROUNDS_MAX})
          </label>
          <input
            id="custom-rounds-input"
            type="number"
            inputMode="numeric"
            min={PRO_CUSTOM_ROUNDS_MIN}
            max={PRO_CUSTOM_ROUNDS_MAX}
            value={draft}
            placeholder={`1–${PRO_CUSTOM_ROUNDS_MAX}`}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditingCustom(false);
              }
            }}
          />
          <button type="submit" className="custom-rounds-set">
            Set
          </button>
          <button
            type="button"
            className="custom-rounds-cancel"
            aria-label="Cancel custom rounds"
            onClick={() => setEditingCustom(false)}
          >
            <Icon name="close" size={16} />
          </button>
        </form>
      )}
      {showProModal && (
        <ProCheckoutDialog
          title="Unlock Custom Rounds with Pro"
          onClose={() => setShowProModal(false)}
        >
          Play up to {PRO_CUSTOM_ROUNDS_MAX} custom rounds in any round-based game — plus larger
          live rooms, your own question banks, and every Whizard Pro feature.
        </ProCheckoutDialog>
      )}
    </>
  );
}

/** The clock: seconds for each question or round, or minutes for a whole puzzle. */
export function TimeRow({
  label,
  id = "time-limit",
  value,
  choices,
  unit,
  editable,
  onChange,
}: {
  label: string;
  /** For a game with two clocks (Impostor's clue and vote times), each its own. */
  id?: string;
  value: number;
  choices: readonly number[];
  unit: "seconds" | "minutes";
  editable: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <SettingRow icon="clock" id={id} label={label}>
      <SettingSelect
        id={id}
        label={label}
        value={String(value)}
        disabled={!editable}
        options={choices.map((n) => ({ value: String(n), label: `${n} ${unit}` }))}
        onChange={(next) => onChange(Number(next))}
      />
    </SettingRow>
  );
}

/**
 * A time that follows from the other choices, shown where Time would be so the rows don't move:
 * "No clock" in Classic, the jigsaw's countdown for its level.
 */
export function FixedTimeRow({ label, value }: { label: string; value: string }) {
  return (
    <SettingRow icon="clock" id="time-limit" label={label}>
      <span className="setting-fixed" id="time-limit">
        <Icon name="lock" size={16} />
        {value}
      </span>
    </SettingRow>
  );
}

/** A small heading over a group of rows: "Game", "Room". */
export function SettingGroup({ children }: { children: ReactNode }) {
  return <p className="setting-group">{children}</p>;
}

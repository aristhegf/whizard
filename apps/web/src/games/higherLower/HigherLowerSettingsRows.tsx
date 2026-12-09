import {
  HIGHER_LOWER_CATEGORIES,
  HIGHER_LOWER_MODES,
  HIGHER_LOWER_PICK_SECONDS,
  HIGHER_LOWER_ROUNDS,
  higherLowerSettingsSchema,
  type HigherLowerCategory,
  type HigherLowerSettings,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, ModeRow, TimeRow } from "../settingRows";

export function parseHigherLowerSettings(settings: unknown): HigherLowerSettings | null {
  const parsed = higherLowerSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const higherLowerCategoryName = (category: HigherLowerCategory) =>
  HIGHER_LOWER_CATEGORIES.find((c) => c.id === category)?.name ?? category;

/**
 * The lobby's one line: "Mixed, Classic, 10 rounds, 10s to pick". Alone, or in Elimination, the
 * game runs until you're out, so it has no length.
 */
export function higherLowerSummary(settings: HigherLowerSettings, players: number): string {
  const mode = HIGHER_LOWER_MODES.find((m) => m.id === settings.mode)?.name;
  const length =
    settings.mode === "elimination"
      ? "last one standing"
      : players <= 1
        ? "one life"
        : `${settings.rounds} rounds`;
  return `${higherLowerCategoryName(settings.deck)}, ${mode}, ${length}, ${settings.pickSeconds}s to pick`;
}

/**
 * Higher or Lower's rows in the lobby's Room Settings list: the category (the game's own
 * choice, first), the mode, then Rounds (Classic with friends only) and the time to pick.
 */
export function HigherLowerSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: HigherLowerSettings;
  editable: boolean;
  onChange: (settings: HigherLowerSettings) => void;
}) {
  const category = HIGHER_LOWER_CATEGORIES.find((c) => c.id === settings.deck);
  return (
    <>
      <SettingRow icon="bulb" id="category" label="Category" hint={category?.description}>
        <SettingSelect
          id="category"
          label="Category"
          value={settings.deck}
          disabled={!editable}
          options={HIGHER_LOWER_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(next) => onChange({ ...settings, deck: next as HigherLowerCategory })}
        />
      </SettingRow>
      <ModeRow
        modes={HIGHER_LOWER_MODES}
        value={settings.mode}
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      {settings.mode === "classic" && (
        <LengthRow
          label="Rounds"
          value={settings.rounds}
          counts={[...HIGHER_LOWER_ROUNDS]}
          editable={editable}
          onChange={(rounds) =>
            onChange({ ...settings, rounds: rounds as HigherLowerSettings["rounds"] })
          }
        />
      )}
      <TimeRow
        label="Time to pick"
        value={settings.pickSeconds}
        choices={[...HIGHER_LOWER_PICK_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(pickSeconds) =>
          onChange({
            ...settings,
            pickSeconds: pickSeconds as HigherLowerSettings["pickSeconds"],
          })
        }
      />
    </>
  );
}

import {
  WHOSE_EYES_ANSWER_SECONDS,
  WHOSE_EYES_MODES,
  WHOSE_EYES_REVEALS,
  WHOSE_EYES_ROUNDS,
  whoseEyesSettingsSchema,
  type WhoseEyesMode,
  type WhoseEyesSettings,
} from "@whizard/game-core";
import { useState } from "react";
import { SettingRow } from "../../ui/SettingSelect";
import { LengthRow, ModeRow, TimeRow } from "../settingRows";
import { categoriesLabel, categoryName, useCategories } from "./categories";
import { CategoryPicker } from "./CategoryPicker";

export function parseWhoseEyesSettings(settings: unknown): WhoseEyesSettings | null {
  const parsed = whoseEyesSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const whoseEyesModeName = (mode: WhoseEyesMode) =>
  WHOSE_EYES_MODES.find((m) => m.id === mode)?.name ?? mode;

/** The lobby's one line: "Auto, Classic, 10 rounds, 15s each". */
export const whoseEyesSummary = ({
  mode,
  categories,
  rounds,
  answerSeconds,
  reveal,
}: WhoseEyesSettings) =>
  `${categoriesLabel(categories)}, ${whoseEyesModeName(mode)}, ${rounds} rounds, ${answerSeconds}s each${reveal === "end" ? ", answers at the end" : ""}`;

/**
 * Whose Eyes?' rows in the lobby's Room Settings list: the game mode, which is Auto (a mixture of
 * every category) or Categories (a pop-up to pick them), who scores, then Rounds and Time limit.
 * Only the host can change them.
 */
export function WhoseEyesSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: WhoseEyesSettings;
  editable: boolean;
  onChange: (settings: WhoseEyesSettings) => void;
}) {
  useCategories();
  const [picking, setPicking] = useState(false);
  const auto = settings.categories.length === 0;
  return (
    <>
      <SettingRow
        icon="games"
        id="game-mode"
        label="Game Mode"
        hint="Auto mixes every category. Categories lets you pick the ones you want."
      >
        <div className="eyes-mode" id="game-mode" role="group" aria-label="Game Mode">
          <button
            type="button"
            aria-pressed={auto}
            disabled={!editable}
            onClick={() => !auto && onChange({ ...settings, categories: [] })}
          >
            Auto
          </button>
          <button
            type="button"
            aria-pressed={!auto}
            aria-haspopup="dialog"
            disabled={!editable}
            onClick={() => setPicking(true)}
          >
            Categories
          </button>
        </div>
      </SettingRow>
      {!auto && <p className="eyes-picked">{settings.categories.map(categoryName).join(", ")}</p>}
      {picking && (
        <CategoryPicker
          picked={settings.categories}
          onPick={(categories) => onChange({ ...settings, categories })}
          onClose={() => setPicking(false)}
        />
      )}
      <ModeRow
        modes={WHOSE_EYES_MODES}
        value={settings.mode}
        label="Scoring"
        id="eyes-scoring"
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      <ModeRow
        modes={WHOSE_EYES_REVEALS}
        value={settings.reveal}
        label="Show answers"
        id="eyes-reveal"
        editable={editable}
        onChange={(reveal) => onChange({ ...settings, reveal })}
      />
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...WHOSE_EYES_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as WhoseEyesSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time limit"
        value={settings.answerSeconds}
        choices={[...WHOSE_EYES_ANSWER_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(answerSeconds) =>
          onChange({
            ...settings,
            answerSeconds: answerSeconds as WhoseEyesSettings["answerSeconds"],
          })
        }
      />
    </>
  );
}

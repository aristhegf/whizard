import {
  WHOSE_EYES_ANSWER_SECONDS,
  WHOSE_EYES_DIFFICULTIES,
  WHOSE_EYES_MODES,
  WHOSE_EYES_ROUNDS,
  whoseEyesSettingsSchema,
  type WhoseEyesMode,
  type WhoseEyesSettings,
} from "@whizard/game-core";
import { useState } from "react";
import { SettingRow } from "../../ui/SettingSelect";
import { LengthRow, LevelRow, ModeRow, TimeRow } from "../settingRows";
import {
  categoriesLabel,
  categoryName,
  useCategories,
  whoseEyesDifficultyName,
} from "./categories";
import { CategoryPicker } from "./CategoryPicker";

export function parseWhoseEyesSettings(settings: unknown): WhoseEyesSettings | null {
  const parsed = whoseEyesSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const whoseEyesModeName = (mode: WhoseEyesMode) =>
  WHOSE_EYES_MODES.find((m) => m.id === mode)?.name ?? mode;

/** The lobby's one line: "Football, Easy, Classic, 10 rounds, 15s each". */
export const whoseEyesSummary = ({
  mode,
  categories,
  difficulty,
  rounds,
  answerSeconds,
}: WhoseEyesSettings) =>
  `${categoriesLabel(categories)}, ${whoseEyesDifficultyName(difficulty)}, ${whoseEyesModeName(mode)}, ${rounds} rounds, ${answerSeconds}s each`;

/**
 * Whose Eyes?' rows in the lobby's Room Settings list: the categories, all of them or the ones
 * ticked in a pop-up; one difficulty for them all; who scores, then Rounds and Time limit.
 * Only the host can change them.
 */
export function WhoseEyesSettingsRows({
  countries,
  settings,
  editable,
  onChange,
}: {
  countries: readonly string[] | undefined;
  settings: WhoseEyesSettings;
  editable: boolean;
  onChange: (settings: WhoseEyesSettings) => void;
}) {
  useCategories();
  const [picking, setPicking] = useState(false);
  const all = settings.categories.length === 0;
  return (
    <>
      <SettingRow
        icon="games"
        id="eyes-categories"
        label="Categories"
        hint="All mixes every category. Choose lets you tick the ones you want."
      >
        <div className="eyes-mode" id="eyes-categories" role="group" aria-label="Categories">
          <button
            type="button"
            aria-pressed={all}
            disabled={!editable}
            onClick={() => !all && onChange({ ...settings, categories: [] })}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={!all}
            aria-haspopup="dialog"
            disabled={!editable}
            onClick={() => setPicking(true)}
          >
            Choose
          </button>
        </div>
      </SettingRow>
      {!all && <p className="eyes-picked">{settings.categories.map(categoryName).join(", ")}</p>}
      {picking && (
        <CategoryPicker
          countries={countries}
          picked={settings.categories}
          onPick={(categories) => onChange({ ...settings, categories })}
          onClose={() => setPicking(false)}
        />
      )}
      <LevelRow
        label="Difficulty"
        hint="It goes for every category you play. Auto picks people at random. If there aren’t enough at one difficulty, the closest one fills in."
        choices={(["auto", ...WHOSE_EYES_DIFFICULTIES] as const).map((d) => ({
          value: d,
          label: whoseEyesDifficultyName(d),
        }))}
        value={settings.difficulty}
        editable={editable}
        onChange={(difficulty) => onChange({ ...settings, difficulty })}
      />
      <ModeRow
        modes={WHOSE_EYES_MODES}
        value={settings.mode}
        label="Scoring"
        id="eyes-scoring"
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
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

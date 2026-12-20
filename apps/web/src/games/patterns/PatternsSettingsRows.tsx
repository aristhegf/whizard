import {
  LEVEL_NAMES,
  PATTERNS_LEVELS,
  PATTERNS_ROUNDS,
  PATTERNS_SECONDS,
  patternsSettingsSchema,
  type PatternsLevel,
  type PatternsSettings,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, TimeRow } from "../settingRows";

export function parsePatternsSettings(settings: unknown): PatternsSettings | null {
  const parsed = patternsSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const patternsLevelName = (level: PatternsLevel) =>
  level === "auto" ? "Auto" : (LEVEL_NAMES[level] ?? level);

export const patternsSummary = (s: PatternsSettings) =>
  `${patternsLevelName(s.level)}, ${s.rounds} rounds, ${s.timeLimitSeconds}s`;

export function PatternsSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: PatternsSettings;
  editable: boolean;
  onChange: (settings: PatternsSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="bolt" id="pat-level" label="Level">
        <SettingSelect
          id="pat-level"
          label="Level"
          value={settings.level}
          disabled={!editable}
          options={PATTERNS_LEVELS.map((l) => ({ value: l, label: patternsLevelName(l) }))}
          onChange={(level) => onChange({ ...settings, level: level as PatternsLevel })}
        />
      </SettingRow>
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...PATTERNS_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as PatternsSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time limit"
        value={settings.timeLimitSeconds}
        choices={[...PATTERNS_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(timeLimitSeconds) =>
          onChange({
            ...settings,
            timeLimitSeconds: timeLimitSeconds as PatternsSettings["timeLimitSeconds"],
          })
        }
      />
    </>
  );
}

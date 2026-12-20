import {
  PREDICT_ME_ANSWER_SECONDS,
  PREDICT_ME_PACKS,
  PREDICT_ME_ROUNDS,
  predictMeSettingsSchema,
  type PredictMePack,
  type PredictMeSettings,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, TimeRow } from "../settingRows";

export function parsePredictMeSettings(settings: unknown): PredictMeSettings | null {
  const parsed = predictMeSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const predictPackName = (pack: PredictMePack) =>
  PREDICT_ME_PACKS.find((p) => p.id === pack)?.name ?? pack;

export const predictMeSummary = (s: PredictMeSettings) =>
  `${predictPackName(s.pack)}, ${s.rounds} rounds, ${s.answerSeconds}s`;

export function PredictMeSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: PredictMeSettings;
  editable: boolean;
  onChange: (settings: PredictMeSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="layers" id="pm-pack" label="Pack">
        <SettingSelect
          id="pm-pack"
          label="Pack"
          value={settings.pack}
          disabled={!editable}
          options={PREDICT_ME_PACKS.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(pack) => onChange({ ...settings, pack: pack as PredictMePack })}
        />
      </SettingRow>
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...PREDICT_ME_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as PredictMeSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time limit"
        value={settings.answerSeconds}
        choices={[...PREDICT_ME_ANSWER_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(answerSeconds) =>
          onChange({
            ...settings,
            answerSeconds: answerSeconds as PredictMeSettings["answerSeconds"],
          })
        }
      />
    </>
  );
}

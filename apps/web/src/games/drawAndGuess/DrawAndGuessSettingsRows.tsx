import {
  DRAW_ROUNDS,
  DRAW_SECONDS,
  IMPOSTOR_PACKS,
  drawAndGuessSettingsSchema,
  type DrawAndGuessSettings,
  type ImpostorPack,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, TimeRow } from "../settingRows";

export function parseDrawAndGuessSettings(settings: unknown): DrawAndGuessSettings | null {
  const parsed = drawAndGuessSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const drawPackName = (pack: ImpostorPack) =>
  IMPOSTOR_PACKS.find((p) => p.id === pack)?.name ?? pack;

export const drawAndGuessSummary = (s: DrawAndGuessSettings) =>
  `${drawPackName(s.wordPack)}, ${s.rounds} ${s.rounds === 1 ? "round" : "rounds"}, ${s.drawSeconds}s`;

export function DrawAndGuessSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: DrawAndGuessSettings;
  editable: boolean;
  onChange: (settings: DrawAndGuessSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="layers" id="draw-pack" label="Word pack">
        <SettingSelect
          id="draw-pack"
          label="Word pack"
          value={settings.wordPack}
          disabled={!editable}
          options={IMPOSTOR_PACKS.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(wordPack) => onChange({ ...settings, wordPack: wordPack as ImpostorPack })}
        />
      </SettingRow>
      <LengthRow
        label="Rounds each"
        value={settings.rounds}
        counts={[...DRAW_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as DrawAndGuessSettings["rounds"] })
        }
      />
      <TimeRow
        label="Draw time"
        value={settings.drawSeconds}
        choices={[...DRAW_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(drawSeconds) =>
          onChange({
            ...settings,
            drawSeconds: drawSeconds as DrawAndGuessSettings["drawSeconds"],
          })
        }
      />
    </>
  );
}

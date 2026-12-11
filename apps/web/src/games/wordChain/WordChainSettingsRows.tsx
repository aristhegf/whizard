import {
  WORD_CHAIN_MIN_LENGTHS,
  WORD_CHAIN_MODES,
  WORD_CHAIN_PACKS,
  WORD_CHAIN_SOLO_SECONDS,
  WORD_CHAIN_TURN_SECONDS,
  wordChainModeName,
  wordChainPackName,
  wordChainSettingsSchema,
  type WordChainPack,
  type WordChainSettings,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { ModeRow, TimeRow } from "../settingRows";

export function parseWordChainSettings(settings: unknown): WordChainSettings | null {
  const parsed = wordChainSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

/** The lobby's one line: "Category Chain, Countries, 15s a turn, 3+ letters, hard letters". */
export function wordChainSummary(s: WordChainSettings): string {
  const parts = [wordChainModeName(s.mode)];
  if (s.mode === "category") parts.push(wordChainPackName(s.pack));
  parts.push(`${s.turnSeconds}s a turn`, `${s.minLength}+ letters`);
  if (s.hardLetters) parts.push("hard letters");
  return parts.join(", ");
}

/** Word Chain's rows in the lobby's Room Settings list. Only the host can change them. */
export function WordChainSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: WordChainSettings;
  editable: boolean;
  onChange: (settings: WordChainSettings) => void;
}) {
  return (
    <>
      <ModeRow
        modes={WORD_CHAIN_MODES}
        value={settings.mode}
        extra={null}
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      {settings.mode === "category" && (
        <SettingRow icon="star" id="pack" label="Category">
          <SettingSelect
            id="pack"
            label="Category"
            value={settings.pack}
            disabled={!editable}
            options={WORD_CHAIN_PACKS.map((p) => ({ value: p.id, label: p.name }))}
            onChange={(next) => onChange({ ...settings, pack: next as WordChainPack })}
          />
        </SettingRow>
      )}
      <TimeRow
        label="Time per turn"
        value={settings.turnSeconds}
        choices={[...WORD_CHAIN_TURN_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(turnSeconds) =>
          onChange({ ...settings, turnSeconds: turnSeconds as WordChainSettings["turnSeconds"] })
        }
      />
      <TimeRow
        id="solo-time"
        label="Solo time"
        value={settings.soloSeconds}
        choices={[...WORD_CHAIN_SOLO_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(soloSeconds) =>
          onChange({ ...settings, soloSeconds: soloSeconds as WordChainSettings["soloSeconds"] })
        }
      />
      <SettingRow icon="letters" id="min-length" label="Shortest word">
        <SettingSelect
          id="min-length"
          label="Shortest word"
          value={String(settings.minLength)}
          disabled={!editable}
          options={WORD_CHAIN_MIN_LENGTHS.map((n) => ({ value: String(n), label: `${n} letters` }))}
          onChange={(next) =>
            onChange({ ...settings, minLength: Number(next) as WordChainSettings["minLength"] })
          }
        />
      </SettingRow>
      <SettingRow icon="flame" id="hard-letters" label="Hard letters">
        <SettingSelect
          id="hard-letters"
          label="Hard letters"
          value={settings.hardLetters ? "on" : "off"}
          disabled={!editable}
          options={[
            { value: "off", label: "Off" },
            { value: "on", label: "On: no easy endings" },
          ]}
          onChange={(next) => onChange({ ...settings, hardLetters: next === "on" })}
        />
      </SettingRow>
    </>
  );
}

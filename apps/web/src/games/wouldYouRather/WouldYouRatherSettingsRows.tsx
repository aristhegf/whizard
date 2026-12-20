import {
  WOULD_YOU_RATHER_PACKS,
  WOULD_YOU_RATHER_ROUNDS,
  WOULD_YOU_RATHER_VOTE_SECONDS,
  wouldYouRatherSettingsSchema,
  type WouldYouRatherPack,
  type WouldYouRatherSettings,
} from "@whizard/game-core";
import { Icon } from "../../ui/Icon";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, TimeRow } from "../settingRows";

export function parseWouldYouRatherSettings(settings: unknown): WouldYouRatherSettings | null {
  const parsed = wouldYouRatherSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const wyrPackName = (pack: WouldYouRatherPack) =>
  WOULD_YOU_RATHER_PACKS.find((p) => p.id === pack)?.name ?? pack;

export const wouldYouRatherSummary = (s: WouldYouRatherSettings) =>
  `${wyrPackName(s.pack)}, ${s.rounds} rounds, ${s.voteSeconds}s${s.anonymousVotes ? ", anonymous" : ""}`;

export function WouldYouRatherSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: WouldYouRatherSettings;
  editable: boolean;
  onChange: (settings: WouldYouRatherSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="layers" id="wyr-pack" label="Pack">
        <SettingSelect
          id="wyr-pack"
          label="Pack"
          value={settings.pack}
          disabled={!editable}
          options={WOULD_YOU_RATHER_PACKS.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(pack) => onChange({ ...settings, pack: pack as WouldYouRatherPack })}
        />
      </SettingRow>
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...WOULD_YOU_RATHER_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as WouldYouRatherSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time limit"
        value={settings.voteSeconds}
        choices={[...WOULD_YOU_RATHER_VOTE_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(voteSeconds) =>
          onChange({
            ...settings,
            voteSeconds: voteSeconds as WouldYouRatherSettings["voteSeconds"],
          })
        }
      />
      <div className="setting-row toggle-row">
        <Icon name="shield" size={20} />
        <span className="setting-label">
          <span id="wyr-anonymous-label">Anonymous votes</span>
        </span>
        <button
          className="switch"
          role="switch"
          aria-checked={settings.anonymousVotes}
          aria-labelledby="wyr-anonymous-label"
          disabled={!editable}
          onClick={() => onChange({ ...settings, anonymousVotes: !settings.anonymousVotes })}
        />
      </div>
    </>
  );
}

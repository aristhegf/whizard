import {
  CATEGORY_CLASH_PACKS,
  CATEGORY_CLASH_ROUNDS,
  CATEGORY_CLASH_SECONDS,
  categoryClashPackName,
  categoryClashSettingsSchema,
  type CategoryClashPack,
  type CategoryClashSettings,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, TimeRow } from "../settingRows";

export function parseCategoryClashSettings(settings: unknown): CategoryClashSettings | null {
  const parsed = categoryClashSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

/** The lobby's one line: "Naija & Africa, 10 rounds, 45s each". */
export const categoryClashSummary = ({ pack, rounds, seconds }: CategoryClashSettings) =>
  `${categoryClashPackName(pack)}, ${rounds} rounds, ${seconds}s each`;

/** Category Clash's rows in the lobby's Room Settings list. Only the host can change them. */
export function CategoryClashSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: CategoryClashSettings;
  editable: boolean;
  onChange: (settings: CategoryClashSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="layers" id="pack" label="Categories">
        <SettingSelect
          id="pack"
          label="Categories"
          value={settings.pack}
          disabled={!editable}
          options={CATEGORY_CLASH_PACKS.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(next) => onChange({ ...settings, pack: next as CategoryClashPack })}
        />
      </SettingRow>
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...CATEGORY_CLASH_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as CategoryClashSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time per round"
        value={settings.seconds}
        choices={[...CATEGORY_CLASH_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(seconds) =>
          onChange({ ...settings, seconds: seconds as CategoryClashSettings["seconds"] })
        }
      />
    </>
  );
}

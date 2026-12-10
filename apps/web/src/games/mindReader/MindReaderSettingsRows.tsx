import {
  LEVEL_CHOICES,
  LEVEL_NAMES,
  MIND_READER_CLUE_SECONDS,
  MIND_READER_ROUNDS,
  MIND_READER_TOPICS,
  mindReaderSettingsSchema,
  mindReaderTopicName,
  type MindReaderSettings,
  type MindReaderTopic,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, LevelRow, TimeRow } from "../settingRows";

export function parseMindReaderSettings(settings: unknown): MindReaderSettings | null {
  const parsed = mindReaderSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

/** The lobby's one line: "Animals, Auto, 10 rounds, a clue every 6s". */
export const mindReaderSummary = ({ topic, level, rounds, clueSeconds }: MindReaderSettings) =>
  `${mindReaderTopicName(topic)}, ${LEVEL_NAMES[level]}, ${rounds} rounds, a clue every ${clueSeconds}s`;

/**
 * Mind Reader's rows in the lobby's Room Settings list: the topic (the game's own choice,
 * first), the level, then Rounds and the time between clues. Only the host can change them.
 */
export function MindReaderSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: MindReaderSettings;
  editable: boolean;
  onChange: (settings: MindReaderSettings) => void;
}) {
  return (
    <>
      <SettingRow icon="bulb" id="topic" label="Topic">
        <SettingSelect
          id="topic"
          label="Topic"
          value={settings.topic}
          disabled={!editable}
          options={MIND_READER_TOPICS.map((t) => ({ value: t.id, label: t.name }))}
          onChange={(next) => onChange({ ...settings, topic: next as MindReaderTopic })}
        />
      </SettingRow>
      <LevelRow
        choices={LEVEL_CHOICES.map((l) => ({ value: l, label: LEVEL_NAMES[l] }))}
        value={settings.level}
        editable={editable}
        onChange={(level) => onChange({ ...settings, level })}
      />
      <LengthRow
        label="Rounds"
        value={settings.rounds}
        counts={[...MIND_READER_ROUNDS]}
        editable={editable}
        onChange={(rounds) =>
          onChange({ ...settings, rounds: rounds as MindReaderSettings["rounds"] })
        }
      />
      <TimeRow
        label="Time per clue"
        value={settings.clueSeconds}
        choices={[...MIND_READER_CLUE_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(clueSeconds) =>
          onChange({ ...settings, clueSeconds: clueSeconds as MindReaderSettings["clueSeconds"] })
        }
      />
    </>
  );
}

import {
  BLUFF_MODES,
  BLUFF_PICK_SECONDS,
  BLUFF_ROUNDS,
  BLUFF_TOPICS,
  BLUFF_TURNS_EACH,
  BLUFF_WRITE_SECONDS,
  bluffSettingsSchema,
  type BluffSettings,
  type BluffTopic,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, ModeRow, TimeRow } from "../settingRows";

export function parseBluffSettings(settings: unknown): BluffSettings | null {
  const parsed = bluffSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const bluffTopicName = (topic: BluffTopic) =>
  BLUFF_TOPICS.find((t) => t.id === topic)?.name ?? topic;

/** The lobby's one line: "Classic, Mixed, 10 rounds, 20s to pick" or "Your Own, 1 turn each…". */
export function bluffSummary(s: BluffSettings): string {
  if (s.mode === "own") {
    const turns = `${s.turnsEach} turn${s.turnsEach === 1 ? "" : "s"} each`;
    return `Your Own, ${turns}, ${s.writeSeconds}s to write, ${s.pickSeconds}s to pick`;
  }
  return `Classic, ${bluffTopicName(s.topic)}, ${s.rounds} rounds, ${s.pickSeconds}s to pick`;
}

/**
 * Bluff Master's rows in the lobby's Room Settings: the mode first, then Classic's topic and
 * rounds, or Your Own's turns and writing time, then the time to pick.
 */
export function BluffSettingsRows({
  settings,
  editable,
  onChange,
}: {
  settings: BluffSettings;
  editable: boolean;
  onChange: (settings: BluffSettings) => void;
}) {
  const classic = settings.mode === "classic";
  return (
    <>
      <ModeRow
        modes={BLUFF_MODES}
        value={settings.mode}
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      {classic ? (
        <>
          <SettingRow icon="bulb" id="topic" label="Topic">
            <SettingSelect
              id="topic"
              label="Topic"
              value={settings.topic}
              disabled={!editable}
              options={BLUFF_TOPICS.map((t) => ({ value: t.id, label: t.name }))}
              onChange={(next) => onChange({ ...settings, topic: next as BluffTopic })}
            />
          </SettingRow>
          <LengthRow
            label="Rounds"
            value={settings.rounds}
            counts={[...BLUFF_ROUNDS]}
            editable={editable}
            onChange={(rounds) =>
              onChange({ ...settings, rounds: rounds as BluffSettings["rounds"] })
            }
          />
        </>
      ) : (
        <>
          <SettingRow icon="users" id="turns-each" label="Turns each">
            <SettingSelect
              id="turns-each"
              label="Turns each"
              value={String(settings.turnsEach)}
              disabled={!editable}
              options={BLUFF_TURNS_EACH.map((n) => ({ value: String(n), label: String(n) }))}
              onChange={(next) =>
                onChange({ ...settings, turnsEach: Number(next) as BluffSettings["turnsEach"] })
              }
            />
          </SettingRow>
          <TimeRow
            label="Time to write"
            value={settings.writeSeconds}
            choices={[...BLUFF_WRITE_SECONDS]}
            unit="seconds"
            editable={editable}
            onChange={(writeSeconds) =>
              onChange({
                ...settings,
                writeSeconds: writeSeconds as BluffSettings["writeSeconds"],
              })
            }
          />
        </>
      )}
      <TimeRow
        label="Time to pick"
        value={settings.pickSeconds}
        choices={[...BLUFF_PICK_SECONDS]}
        unit="seconds"
        editable={editable}
        onChange={(pickSeconds) =>
          onChange({ ...settings, pickSeconds: pickSeconds as BluffSettings["pickSeconds"] })
        }
      />
    </>
  );
}

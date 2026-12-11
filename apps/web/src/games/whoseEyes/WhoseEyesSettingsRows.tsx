import {
  WHOSE_EYES_ANSWER_SECONDS,
  WHOSE_EYES_MODES,
  WHOSE_EYES_REVEALS,
  WHOSE_EYES_ROUNDS,
  WHOSE_EYES_TOPICS,
  whoseEyesSettingsSchema,
  whoseEyesTopicName,
  type WhoseEyesMode,
  type WhoseEyesSettings,
  type WhoseEyesTopic,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { LengthRow, ModeRow, TimeRow } from "../settingRows";

export function parseWhoseEyesSettings(settings: unknown): WhoseEyesSettings | null {
  const parsed = whoseEyesSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

export const whoseEyesModeName = (mode: WhoseEyesMode) =>
  WHOSE_EYES_MODES.find((m) => m.id === mode)?.name ?? mode;

/** The lobby's one line: "Classic, Nigerian Music, 10 rounds, 15s each". */
export const whoseEyesSummary = ({
  mode,
  topic,
  rounds,
  answerSeconds,
  reveal,
}: WhoseEyesSettings) =>
  `${whoseEyesModeName(mode)}, ${whoseEyesTopicName(topic)}, ${rounds} rounds, ${answerSeconds}s each${reveal === "end" ? ", faces at the end" : ""}`;

/**
 * Whose Eyes?' rows in the lobby's Room Settings list: the topic and the mode (the game's own
 * choices, first), then Rounds and Time limit. Only the host can change them.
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
  return (
    <>
      <SettingRow icon="star" id="eyes-topic" label="Topic">
        <SettingSelect
          id="eyes-topic"
          label="Topic"
          value={settings.topic}
          disabled={!editable}
          options={WHOSE_EYES_TOPICS.map((t) => ({ value: t.id, label: t.name }))}
          onChange={(next) => onChange({ ...settings, topic: next as WhoseEyesTopic })}
        />
      </SettingRow>
      <ModeRow
        modes={WHOSE_EYES_MODES}
        value={settings.mode}
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      <ModeRow
        modes={WHOSE_EYES_REVEALS}
        value={settings.reveal}
        label="Faces"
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

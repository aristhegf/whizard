import {
  EMOJI_DECODER_CATEGORIES,
  EMOJI_DECODER_ROUNDS,
  EMOJI_DECODER_TIME_LIMITS_SECONDS,
  emojiDecoderSettingsSchema,
  type EmojiDecoderCategory,
  SAY_WHAT_ROUNDS,
  SAY_WHAT_TIME_LIMITS_SECONDS,
  SAY_WHAT_TYPES,
  sayWhatSettingsSchema,
  type SayWhatTypeChoice,
  LEVEL_CHOICES,
  LEVEL_NAMES,
  ROUNDS_MODES,
  SPOT_IT_ROUNDS,
  SPOT_IT_TIME_LIMITS_SECONDS,
  WORD_RUSH_ROUNDS,
  WORD_RUSH_TIME_LIMITS_SECONDS,
  spotItSettingsSchema,
  wordRushSettingsSchema,
  type LevelChoice,
  type RoundsMode,
} from "@whizard/game-core";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";
import { eliminationLength, LengthRow, LevelRow, ModeRow, TimeRow } from "../settingRows";

export type RoundsGameId = "word-rush" | "spot-it" | "emoji-decoder" | "say-what";

export interface RoundsSettings {
  mode: RoundsMode;
  level: LevelChoice;
  rounds: number;
  timeLimitSeconds: number;
  /** Emoji Decoder's category or Say What?'s puzzle type. */
  theme?: EmojiDecoderCategory | SayWhatTypeChoice;
}

const OPTIONS: Record<RoundsGameId, { rounds: readonly number[]; seconds: readonly number[] }> = {
  "word-rush": { rounds: WORD_RUSH_ROUNDS, seconds: WORD_RUSH_TIME_LIMITS_SECONDS },
  "spot-it": { rounds: SPOT_IT_ROUNDS, seconds: SPOT_IT_TIME_LIMITS_SECONDS },
  "emoji-decoder": {
    rounds: EMOJI_DECODER_ROUNDS,
    seconds: EMOJI_DECODER_TIME_LIMITS_SECONDS,
  },
  "say-what": {
    rounds: SAY_WHAT_ROUNDS,
    seconds: SAY_WHAT_TIME_LIMITS_SECONDS,
  },
};

/** What a round's puzzle is called: "10 words a round". */
export const roundsNoun = (id: RoundsGameId) =>
  id === "word-rush" ? "words" : id === "emoji-decoder" || id === "say-what" ? "puzzles" : "grids";

export const isRoundsGame = (id: string): id is RoundsGameId => id in OPTIONS;

export function parseRoundsSettings(id: RoundsGameId, settings: unknown): RoundsSettings | null {
  const schema =
    id === "word-rush"
      ? wordRushSettingsSchema
      : id === "emoji-decoder"
        ? emojiDecoderSettingsSchema
        : id === "say-what"
          ? sayWhatSettingsSchema
          : spotItSettingsSchema;
  const parsed = schema.safeParse(settings);
  return parsed.success ? parsed.data : null;
}

/** Word Rush's and Spot It's rows in the lobby's Room Settings list. */
export function RoundsSettingsRows({
  game,
  settings,
  players,
  editable,
  onChange,
}: {
  game: RoundsGameId;
  settings: RoundsSettings;
  /** Players in the room now, for how long an Elimination game will be. */
  players: number;
  editable: boolean;
  onChange: (settings: RoundsSettings) => void;
}) {
  const options = OPTIONS[game];
  const elimination = settings.mode === "elimination";
  const noun = roundsNoun(game);
  return (
    <>
      {game === "emoji-decoder" && (
        <SettingRow icon="star" id="category" label="Category">
          <SettingSelect
            id="category"
            label="Category"
            value={settings.theme ?? "mixed"}
            disabled={!editable}
            options={EMOJI_DECODER_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(next) => onChange({ ...settings, theme: next as EmojiDecoderCategory })}
          />
        </SettingRow>
      )}
      {game === "say-what" && (
        <SettingRow icon="chat" id="puzzle-type" label="Puzzle Type">
          <SettingSelect
            id="puzzle-type"
            label="Puzzle Type"
            value={settings.theme ?? "mixed"}
            disabled={!editable}
            options={SAY_WHAT_TYPES.map((t) => ({ value: t.id, label: t.name }))}
            onChange={(next) => onChange({ ...settings, theme: next as SayWhatTypeChoice })}
          />
        </SettingRow>
      )}
      <ModeRow
        modes={ROUNDS_MODES}
        value={settings.mode}
        extra={elimination ? eliminationLength(players, settings.rounds, noun) : null}
        editable={editable}
        onChange={(mode) => onChange({ ...settings, mode })}
      />
      <LevelRow
        choices={LEVEL_CHOICES.map((l) => ({ value: l, label: LEVEL_NAMES[l] }))}
        value={settings.level}
        editable={editable}
        onChange={(level) => onChange({ ...settings, level })}
      />
      {/* In Elimination the number is each round's; played straight through, it's the game's. */}
      <LengthRow
        label={elimination ? `${noun[0]!.toUpperCase()}${noun.slice(1)} per round` : "Rounds"}
        value={settings.rounds}
        counts={options.rounds}
        editable={editable}
        onChange={(rounds) => onChange({ ...settings, rounds })}
      />
      <TimeRow
        label="Time per Round"
        value={settings.timeLimitSeconds}
        choices={options.seconds}
        unit="seconds"
        editable={editable}
        onChange={(timeLimitSeconds) => onChange({ ...settings, timeLimitSeconds })}
      />
    </>
  );
}

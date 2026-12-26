import { z } from "zod";

export const CHAT_MAX_LENGTH = 200;

/** The reactions offered first when a chat message is held down. */
export const CHAT_QUICK_REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥"] as const;

/**
 * The Whizard emojis: each is an emotion, shown on the face of whoever sends it. In a message or a
 * reaction one is a single character from Unicode's private range, so it's counted, cut and typed
 * over like any other. A character is never given another meaning, and new ones go on the end.
 * `plain` stands in where only ordinary emoji can be shown.
 */
export const WHIZARD_EMOJIS = [
  { id: "laugh", char: "\uee10", name: "Laughing", plain: "😂" },
  { id: "cry", char: "\uee11", name: "Crying", plain: "😭" },
  { id: "shock", char: "\uee12", name: "Shocked", plain: "😱" },
  { id: "angry", char: "\uee13", name: "Angry", plain: "😡" },
  { id: "party", char: "\uee14", name: "Celebrating", plain: "🥳" },
  { id: "sideeye", char: "\uee15", name: "Side-eye", plain: "🙄" },
  { id: "finished", char: "\uee16", name: "You’re finished", plain: "😈" },
  { id: "love", char: "\uee17", name: "Love it", plain: "😍" },
  { id: "think", char: "\uee18", name: "Thinking", plain: "🤔" },
  { id: "sleep", char: "\uee19", name: "Sleeping", plain: "😴" },
  { id: "cool", char: "\uee1a", name: "Too easy", plain: "😎" },
  { id: "dead", char: "\uee1b", name: "I’m dead", plain: "😵" },
] as const;

export type WhizardEmoji = (typeof WHIZARD_EMOJIS)[number];
export type Mood = WhizardEmoji["id"];

const BY_CHAR: ReadonlyMap<string, WhizardEmoji> = new Map(WHIZARD_EMOJIS.map((e) => [e.char, e]));
export const whizardEmoji = (char: string): WhizardEmoji | undefined => BY_CHAR.get(char);

/** A message with ordinary emoji in place of the Whizard ones, for reading out or copying. */
export const plainChatText = (text: string): string =>
  text.replace(/[\uee10-\uee1b]/g, (char) => whizardEmoji(char)?.plain ?? char);

/** The Whizard emojis offered first when a chat message is held down. */
export const WHIZARD_QUICK_REACTIONS: readonly WhizardEmoji[] = WHIZARD_EMOJIS.filter(({ id }) =>
  ["laugh", "cry", "shock", "angry", "sideeye", "finished"].includes(id),
);

/** Every ordinary emoji the chat's picker offers. A message can be reacted to with these, or a Whizard one. */
export const CHAT_EMOJI_GROUPS: readonly { name: string; emojis: readonly string[] }[] = [
  {
    name: "Faces",
    emojis: (
      "😂 🤣 😀 😄 😁 😅 😊 🙂 😉 😍 🥰 😘 😜 🤪 😝 😎 🤩 🥳 😏 😌 " +
      "🤔 🤨 😐 😑 🙄 😬 🤭 🤫 🤗 😮 😲 😱 😳 🥺 😢 😭 😤 😠 😡 🤬 " +
      "🤯 😴 🥱 🤤 😵 🤢 🤮 🤧 🥵 🥶 😇 🤓 🧐 🤠 🤡 😈 👿 💀 👻 👽 🤖 💩 🙈 🙉 🙊"
    ).split(" "),
  },
  {
    name: "Hands and people",
    emojis: (
      "👍 👎 👏 🙌 🙏 🤝 👊 ✊ 🤞 ✌️ 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ " +
      "✋ 👋 🫡 🫶 💪 🧠 👀 👂 👄 🤷 🤦 🙋 🙅 🙆 🙇 💃 🕺 🏃 🧍 👑"
    ).split(" "),
  },
  {
    name: "Hearts and feelings",
    emojis: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❤️‍🔥 💕 💯 💢 💥 💫 💦 💨 💤 🔥 ✨ ⭐ 🌟 ⚡".split(" "),
  },
  {
    name: "Games and parties",
    emojis: (
      "🏆 🥇 🥈 🥉 🏅 🎮 🎯 🎲 🧩 🃏 🎉 🎊 🎈 🎁 🎂 🎵 🎶 🎤 🥁 📣 " +
      "⚽ 🏀 🏈 🎾 🏁 🚩 🚀 💣 🧨 ⏰ ⏳ 💡 💰 💸 🧢 👟 📸 📱 ✅ ❌ ❓ ❗ 🚨"
    ).split(" "),
  },
  {
    name: "Food and nature",
    emojis: (
      "🍿 🍕 🍔 🍟 🍗 🍚 🍜 🌶️ 🍉 🍌 🍎 🥑 🍩 🍪 🍫 🍦 ☕ 🍺 🥂 🧃 " +
      "🐐 🐍 🐶 🐱 🐒 🦁 🐔 🐢 🐌 🦋 🌹 🌍 🌙 ☀️ 🌈 🌧️ ❄️"
    ).split(" "),
  },
];

const CHAT_EMOJIS: ReadonlySet<string> = new Set([
  ...WHIZARD_EMOJIS.map((e) => e.char),
  ...CHAT_QUICK_REACTIONS,
  ...CHAT_EMOJI_GROUPS.flatMap((group) => group.emojis),
]);

export const chatEmojiSchema = z
  .string()
  .max(16)
  .refine((emoji) => CHAT_EMOJIS.has(emoji));

export const chatMessageSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  nickname: z.string(),
  avatar: z.string().nullable(),
  text: z.string().max(CHAT_MAX_LENGTH),
  at: z.number(),
  /** The message this one answers, as it read then: it may be too old to still be in the chat. */
  replyTo: z
    .object({ id: z.string(), playerId: z.string(), nickname: z.string(), text: z.string() })
    .optional(),
  /** One for each player who reacted, in the order they did. */
  reactions: z
    .array(z.object({ playerId: z.string(), nickname: z.string(), emoji: z.string() }))
    .optional(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

import { z } from "zod";

export const CHAT_MAX_LENGTH = 200;

/** The reactions offered first when a chat message is held down. */
export const CHAT_QUICK_REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥"] as const;

/** Every emoji the chat's picker offers, which are also the ones a message can be reacted to with. */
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

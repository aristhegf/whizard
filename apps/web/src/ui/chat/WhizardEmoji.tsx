import { whizardEmoji, type WhizardEmoji as Emoji } from "@whizard/protocol";
import type { CSSProperties } from "react";
import { useEmojiPicture } from "../../avatar/emoji";

/**
 * A Whizard emoji on this avatar's face, as big as the text it's in. The character itself is there
 * too, blank and as wide as the picture (styles/whizard-emoji.woff), so lines break where they do
 * in the box it was typed in.
 */
export function WhizardEmoji({
  emoji,
  avatar,
}: {
  emoji: Emoji;
  avatar: string | null | undefined;
}) {
  const picture = useEmojiPicture(avatar, emoji.id);
  return (
    <span
      className="whizard-emoji"
      role="img"
      aria-label={emoji.name}
      style={{ "--face": picture ? `url(${picture})` : "none" } as CSSProperties}
    >
      {emoji.char}
    </span>
  );
}

/** What someone said, with its Whizard emojis on their face. */
export function ChatText({ text, avatar }: { text: string; avatar: string | null | undefined }) {
  return text.split(/([\uee10-\uee1b])/).map((part, i) => {
    const emoji = whizardEmoji(part);
    return emoji ? <WhizardEmoji key={i} emoji={emoji} avatar={avatar} /> : part;
  });
}

import { CHAT_EMOJI_GROUPS, WHIZARD_EMOJIS } from "@whizard/protocol";
import { WhizardEmoji } from "./WhizardEmoji";

/** Every emoji the chat offers, to scroll through: the Whizard ones, on your own face, first. */
export function EmojiPicker({
  label,
  avatar,
  onPick,
}: {
  label: string;
  avatar: string | null | undefined;
  onPick: (emoji: string) => void;
}) {
  return (
    <div className="emoji-picker" role="group" aria-label={label}>
      <section aria-label="Your Whizard">
        <h3>Your Whizard</h3>
        <div className="emoji-grid whizard">
          {WHIZARD_EMOJIS.map((emoji) => (
            <button
              key={emoji.id}
              type="button"
              title={emoji.name}
              onClick={() => onPick(emoji.char)}
            >
              <WhizardEmoji emoji={emoji} avatar={avatar} />
            </button>
          ))}
        </div>
      </section>
      {CHAT_EMOJI_GROUPS.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h3>{group.name}</h3>
          <div className="emoji-grid">
            {group.emojis.map((emoji) => (
              <button key={emoji} type="button" onClick={() => onPick(emoji)}>
                {emoji}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

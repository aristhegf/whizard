import { CHAT_EMOJI_GROUPS } from "@whizard/protocol";

/** Every emoji the chat offers, to scroll through. */
export function EmojiPicker({ label, onPick }: { label: string; onPick: (emoji: string) => void }) {
  return (
    <div className="emoji-picker" role="group" aria-label={label}>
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

import { Icon } from "../Icon";
import { useRoomChatState } from "./useRoomChat";

/** Opens the room chat from inside a game, with how many messages are new. */
export function ChatButton({ className = "icon-btn" }: { className?: string }) {
  const chat = useRoomChatState();
  if (!chat) return null;
  return (
    <button
      type="button"
      className={`${className} chat-open-btn`}
      aria-label={chat.unread > 0 ? `Chat, ${chat.unread} new` : "Chat"}
      aria-expanded={chat.open}
      onClick={chat.open ? chat.hide : chat.show}
    >
      <Icon name="chat" size={22} />
      {chat.unread > 0 && <span className="chat-count">{chat.unread}</span>}
    </button>
  );
}

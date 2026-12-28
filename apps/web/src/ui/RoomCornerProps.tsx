import { useState } from "react";
import { play, useMusicEnabled, useMuted } from "../sounds";
import { useRoomChatState } from "./chat/useRoomChat";
import { Icon } from "./Icon";
import { AudioDialog } from "./SettingsDialog";

/**
 * Interactive bottom-corner 3D stage props shared across every game room:
 * - Bottom-left Speaker: opens the Sound & Music settings popup.
 * - Bottom-right Mic: opens the Room Chat box (with unread count badge).
 */
export function RoomCornerProps() {
  const [audioOpen, setAudioOpen] = useState(false);
  const muted = useMuted();
  const music = useMusicEnabled();
  const chat = useRoomChatState();

  const toggleAudio = () => {
    play("pop");
    setAudioOpen(true);
  };

  const toggleChat = () => {
    play("pop");
    if (!chat) return;
    if (chat.open) chat.hide();
    else chat.show();
  };

  return (
    <>
      <button
        type="button"
        className={`room-prop room-prop-speaker${muted ? " is-muted" : ""}`}
        aria-label={muted ? "Sound & music settings (muted)" : "Sound & music settings"}
        aria-expanded={audioOpen}
        title={muted ? "Sound muted — click to adjust" : music ? "Sound & music" : "Sound settings"}
        onClick={toggleAudio}
      >
        <img
          src="/art/props/speaker.webp"
          alt=""
          width={295}
          height={360}
          draggable={false}
          aria-hidden="true"
        />
        {muted && (
          <span className="room-prop-chip muted-chip" aria-hidden="true">
            <Icon name="muted" size={12} stroke={2.6} />
          </span>
        )}
      </button>

      {chat && (
        <button
          type="button"
          className={`room-prop room-prop-mic${chat.open ? " is-open" : ""}`}
          aria-label={chat.unread > 0 ? `Chat, ${chat.unread} new` : "Chat"}
          aria-expanded={chat.open}
          title="Room chat"
          onClick={toggleChat}
        >
          <img
            src="/art/props/mic.webp"
            alt=""
            width={274}
            height={360}
            draggable={false}
            aria-hidden="true"
          />
          {chat.unread > 0 && (
            <span className="room-prop-badge" aria-hidden="true">
              {chat.unread > 99 ? "99+" : chat.unread}
            </span>
          )}
        </button>
      )}

      {audioOpen && <AudioDialog onClose={() => setAudioOpen(false)} />}
    </>
  );
}

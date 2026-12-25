import { useState } from "react";
import { CATALOG } from "../catalog";
import type { RoomClient, RoomSnapshot } from "../roomClient";
import { BottomSheet } from "./BottomSheet";
import { Icon, type IconName } from "./Icon";

const PRESETS: { id: string; label: string; icon: IconName; games: string[] }[] = [
  {
    id: "squad",
    label: "Friday Squad",
    icon: "users",
    games: ["most-likely-to", "impostor", "bluff-master", "category-clash"],
  },
  {
    id: "couples",
    label: "Couples Night",
    icon: "heart",
    games: ["how-well", "predict-me", "would-you-rather"],
  },
  {
    id: "brain",
    label: "Brainiac",
    icon: "bulb",
    games: ["quiz", "higher-lower", "connections", "patterns"],
  },
];

const gameName = (id: string) => CATALOG.find((g) => g.id === id)?.name ?? id;

/**
 * Lobby section for Game Night Playlist Mode: lets the host queue a multi-game lineup with one
 * tap and shows the running Squad Champion standings once at least one multiplayer game finishes.
 */
export function GameNightPanel({
  room,
  client,
  isHost,
}: {
  room: RoomSnapshot;
  client: RoomClient;
  isHost: boolean;
}) {
  const queue = room.playlist;
  const scores = room.nightScores;
  const [combining, setCombining] = useState(false);
  if (!isHost && queue.length === 0 && scores.length === 0) return null;

  return (
    <section className="panel night-panel" aria-label="Game Night Playlist">
      <div className="night-head">
        <span className="night-title">
          <Icon name="trophy" size={16} />
          Game Night
        </span>
        {isHost && queue.length > 0 && (
          <button
            type="button"
            className="btn-link night-clear"
            onClick={() => client.setPlaylist([])}
          >
            Clear queue
          </button>
        )}
      </div>

      {scores.length > 0 && (
        <ol className="night-scores" aria-label="Squad standings tonight">
          {scores.slice(0, 4).map((s, i) => (
            <li key={s.playerId} className={`night-score${i === 0 ? " lead" : ""}`}>
              <span className="night-rank">
                {i === 0 ? <Icon name="crown" size={14} /> : `#${i + 1}`}
              </span>
              <span className="night-who">{s.nickname}</span>
              <span className="night-wins">
                {s.wins} {s.wins === 1 ? "win" : "wins"}
              </span>
            </li>
          ))}
        </ol>
      )}
      {isHost && scores.length > 1 && (
        <button type="button" className="btn-link night-combine" onClick={() => setCombining(true)}>
          Someone listed twice?
        </button>
      )}
      {combining && (
        <CombineSheet room={room} client={client} onClose={() => setCombining(false)} />
      )}

      {queue.length > 0 ? (
        <div className="night-queue">
          <span className="night-upnext">Up next:</span>
          <ol className="night-chips">
            {queue.map((id, idx) => (
              <li key={`${id}-${idx}`} className="night-chip">
                <span>{gameName(id)}</span>
                {isHost && (
                  <button
                    type="button"
                    className="night-chip-x"
                    aria-label={`Remove ${gameName(id)} from playlist`}
                    onClick={() => client.setPlaylist(queue.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        isHost && (
          <div className="night-presets">
            <span className="night-upnext">Queue a playlist:</span>
            <div className="night-preset-row">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="night-preset-btn"
                  onClick={() => client.setPlaylist(preset.games)}
                >
                  <Icon name={preset.icon} size={13} />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )
      )}
    </section>
  );
}

/**
 * The host picks the rows of tonight's standings that are one person, who joined more than once
 * (on another phone, or under another name), to add them up into one.
 */
function CombineSheet({
  room,
  client,
  onClose,
}: {
  room: RoomSnapshot;
  client: RoomClient;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  // Rows can go while the sheet is open.
  const rows = room.nightScores.filter((s) => picked.includes(s.playerId));
  const here = new Set(room.players.filter((p) => p.connected).map((p) => p.id));
  const hereNow = rows.find((s) => here.has(s.playerId))?.playerId;
  const wins = rows.reduce((n, s) => n + s.wins, 0);

  return (
    <BottomSheet
      labelledBy="combine-title"
      className="lobby-sheet"
      onClose={onClose}
      header={(close) => (
        <div className="game-sheet-head">
          <h2 id="combine-title" className="game-sheet-title">
            Same person?
          </h2>
          <button type="button" className="game-sheet-close" aria-label="Close" onClick={close}>
            <Icon name="close" size={20} stroke={2.4} />
          </button>
        </div>
      )}
    >
      {(close) => (
        <div className="lobby-sheet-body combine-body">
          <p className="muted">
            Pick every row that’s one person. Their wins are added up. This can’t be undone.
          </p>
          <ul className="combine-rows" aria-label="Tonight’s standings">
            {room.nightScores.map((s) => (
              <li key={s.playerId}>
                <label className="combine-row">
                  <input
                    type="checkbox"
                    checked={picked.includes(s.playerId)}
                    // Two people who are both here can't be one.
                    disabled={!!hereNow && hereNow !== s.playerId && here.has(s.playerId)}
                    onChange={() =>
                      setPicked((ids) =>
                        ids.includes(s.playerId)
                          ? ids.filter((id) => id !== s.playerId)
                          : [...ids, s.playerId],
                      )
                    }
                  />
                  <span className="combine-who">
                    <strong>{s.nickname}</strong>
                    <span className="muted">
                      {here.has(s.playerId) ? "Here now, " : ""}
                      {s.games} {s.games === 1 ? "game" : "games"}
                    </span>
                  </span>
                  <span className="night-wins">
                    {s.wins} {s.wins === 1 ? "win" : "wins"}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={rows.length < 2}
            onClick={() => {
              client.combineScores(rows.map((s) => s.playerId));
              close();
            }}
          >
            {rows.length < 2
              ? "Pick two or more"
              : `Combine into one with ${wins} ${wins === 1 ? "win" : "wins"}`}
          </button>
        </div>
      )}
    </BottomSheet>
  );
}

/**
 * Floating banner shown to the host on any finished game's podium when a playlist has games
 * queued up, so the whole squad jumps straight to the next game with one tap.
 */
export function NextPlaylistBanner({
  room,
  client,
  isHost,
}: {
  room: RoomSnapshot;
  client: RoomClient;
  isHost: boolean;
}) {
  if (room.phase !== "finished" || room.playlist.length === 0) return null;
  const nextName = gameName(room.playlist[0]!);
  return (
    <div className="night-banner" role="region" aria-label="Next game in playlist">
      <div className="night-banner-text">
        <span className="night-banner-kicker">Game Night · {room.playlist.length} left</span>
        <strong>Up next: {nextName}</strong>
      </div>
      {isHost && (
        <button
          type="button"
          className="btn btn-gold night-banner-btn"
          onClick={() => client.nextPlaylistGame()}
        >
          Next Game →
        </button>
      )}
    </div>
  );
}

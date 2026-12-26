import { useState } from "react";
import type { RoomClient, RoomSnapshot } from "../roomClient";
import { BottomSheet } from "./BottomSheet";
import { gameName } from "./gameQueue";
import { Icon } from "./Icon";

/**
 * Tonight in the lobby: who has won the most, once a multiplayer game has finished, and what's
 * queued up next. On phones the queue has a line of its own, so there it's only the standings.
 */
export function GameNightPanel({
  room,
  isHost,
  onQueue,
}: {
  room: RoomSnapshot;
  isHost: boolean;
  /** Opens the queue; without it, only the standings show. */
  onQueue?: () => void;
}) {
  const queue = onQueue ? room.playlist : [];
  const scores = room.nightScores;
  const canQueue = isHost && !!onQueue;
  if (!canQueue && queue.length === 0 && scores.length === 0) return null;

  return (
    <section className="panel night-panel" aria-label="Game Night">
      <div className="night-head">
        <span className="night-title">
          <Icon name="trophy" size={16} />
          Game Night
        </span>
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

      {queue.length > 0 && (
        <div className="night-queue">
          <span className="night-upnext">Up next:</span>
          <ol className="night-chips">
            {queue.map((id, idx) => (
              <li key={`${id}-${idx}`} className="night-chip">
                {gameName(id)}
              </li>
            ))}
          </ol>
        </div>
      )}
      {canQueue && (
        <button type="button" className="btn night-open" onClick={onQueue}>
          <Icon name={queue.length > 0 ? "pencil" : "plus"} size={16} />
          {queue.length > 0 ? "Change Queue" : "Queue Games"}
        </button>
      )}
    </section>
  );
}

/**
 * The host picks the rows of tonight's standings that are one person, who joined more than once
 * (on another phone, or under another name), to add them up into one.
 */
export function CombineSheet({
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

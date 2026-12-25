import { useEffect, useRef } from "react";
import type { RoomClient, RoomSnapshot } from "../roomClient";
import { play } from "../sounds";
import { Icon } from "./Icon";

/**
 * Someone has come in on a browser the room doesn't know, saying they're a player who's offline.
 * The host says whether it's them, on whatever screen they're on; while the host is away, anyone
 * in the room can.
 */
export function SeatClaims({
  room,
  client,
  playerId,
}: {
  room: RoomSnapshot;
  client: RoomClient;
  playerId: string;
}) {
  const host = room.players.find((p) => p.id === room.hostId);
  // The host's own place may be the one asked for, while their old phone still looks connected.
  const claim = room.claims.find(
    (c) =>
      c.playerId !== playerId &&
      (room.hostId === playerId || !host?.connected || c.playerId === host.id),
  );
  const player = room.players.find((p) => p.id === claim?.playerId);
  const id = claim?.id ?? null;
  const heard = useRef<string | null>(null);
  useEffect(() => {
    if (id && heard.current !== id) play("join");
    heard.current = id;
  }, [id]);

  if (!claim || !player) return null;
  return (
    <div className="ping-bar claim-bar" role="region" aria-label="Someone coming back">
      <Icon name="bell" size={20} />
      <span className="return-text" aria-live="polite">
        <strong>{player.nickname}</strong> wants back in. Is it them?
      </span>
      <button className="btn btn-small" onClick={() => client.answerClaim(claim.id, false)}>
        No
      </button>
      <button className="btn btn-small btn-gold" onClick={() => client.answerClaim(claim.id, true)}>
        Let in
      </button>
    </div>
  );
}

import { useEffect, useState, useSyncExternalStore } from "react";
import { RoomClient, type RoomClientState } from "./roomClient";

/**
 * Connects to a room for as long as the calling component is mounted. Remount to change rooms.
 * With `screen`, it shows the room on a television rather than joining it.
 */
export function useRoom(
  code: string,
  screen = false,
): { client: RoomClient; state: RoomClientState } {
  const [client] = useState(() => new RoomClient(code, screen));

  useEffect(() => {
    client.start();
    return () => client.stop();
  }, [client]);

  const state = useSyncExternalStore(client.subscribe, client.getState);
  return { client, state };
}

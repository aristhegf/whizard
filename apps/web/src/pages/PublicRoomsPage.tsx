import { useEffect, useState } from "react";
import { createRoom, fetchPublicRooms, type PublicRoomListing } from "../api";
import { CATALOG, GAME_GROUPS, type GameGroup } from "../catalog";
import { linkTo, navigate, roomPath } from "../router";
import { createFailed, TopLayout } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { Loading } from "../ui/Loading";
import { ErrorLine } from "../ui/Study";
import { useToast } from "../ui/toast";

const REFRESH_MS = 8_000;

export function PublicRoomsPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState<PublicRoomListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<GameGroup | "all">("all");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const poll = () => {
      fetchPublicRooms()
        .then((next) => {
          if (cancelled) return;
          setRooms(next);
          setError(null);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Could not load open rooms.");
          setLoading(false);
        });
    };
    poll();
    const timer = setInterval(poll, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const startPublic = () => {
    if (creating) return;
    setCreating(true);
    createRoom(undefined, "quiz", { isPublic: true })
      .then((code) => navigate(roomPath(code)))
      .catch((err: unknown) => {
        setCreating(false);
        toast.show({ title: createFailed(err), status: "error" });
      });
  };

  const visible = rooms.filter((r) => {
    if (group === "all") return true;
    const g = CATALOG.find((c) => c.id === r.game);
    return g?.groups.includes(group);
  });

  return (
    <TopLayout active="rooms" className="rooms-page">
      <div className="rooms-shell">
        <h1 className="page-title">Open rooms</h1>
        <section className="tray" aria-labelledby="host-title">
          <div className="tray-words">
            <h2 id="host-title">Play with anyone</h2>
            <p>Join a room below, or open your own for others to jump into.</p>
          </div>
          <img className="tray-art" src="/art/mascot/run.webp" alt="" width={120} height={120} />
          <div className="tray-actions">
            <button
              type="button"
              className="s-btn gold big"
              disabled={creating}
              onClick={startPublic}
            >
              <Icon name="plus" size={18} stroke={2.4} />
              {creating ? "Opening…" : "Open a public room"}
            </button>
          </div>
        </section>

        {rooms.length > 0 && (
          <div className="s-chips slide" role="group" aria-label="Kind of game">
            {GAME_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="s-chip"
                aria-pressed={group === g.id}
                onClick={() => setGroup(g.id)}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorLine error={error} />
        ) : visible.length === 0 ? (
          <p className="s-empty">
            {rooms.length === 0
              ? "No open rooms right now. New ones show up here by themselves."
              : "No open rooms with that kind of game."}
          </p>
        ) : (
          <ul className="rooms-grid" aria-label="Public rooms">
            {visible.map((r) => {
              const game = CATALOG.find((c) => c.id === r.game);
              const art = game?.cover ?? game?.art ?? "/art/games/quiz.webp";
              return (
                <li key={r.code} className="panel room-listing">
                  <div className="room-listing-art">
                    <img src={art} alt="" />
                    <span className={`room-phase-pill ${r.phase}`}>
                      {r.phase === "lobby" ? "Waiting" : "Live"}
                    </span>
                  </div>
                  <div className="room-listing-body">
                    <div className="room-listing-top">
                      <strong className="room-listing-name">{game?.name ?? r.game}</strong>
                      <span className="room-listing-code" translate="no">
                        {r.code}
                      </span>
                    </div>
                    <p className="room-listing-meta">
                      <span>{r.host ? `Host: ${r.host}` : "Open room"}</span>
                      <span>
                        {r.online}/{r.maxPlayers} players
                      </span>
                    </p>
                    <a className="s-btn accent block" {...linkTo(roomPath(r.code))}>
                      Join room
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </TopLayout>
  );
}

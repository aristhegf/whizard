import { useCallback, useEffect, useState } from "react";
import { createRoom, fetchPublicRooms, type PublicRoomListing } from "../api";
import { CATALOG, GAME_GROUPS, type GameGroup } from "../catalog";
import { linkTo, navigate, roomPath } from "../router";
import { createFailed, TopLayout } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { useToast } from "../ui/toast";

const REFRESH_MS = 8_000;

export function PublicRoomsPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState<PublicRoomListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<GameGroup | "all">("all");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await fetchPublicRooms();
      setRooms(next);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load open rooms.");
    } finally {
      setLoading(false);
    }
  }, []);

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
        <header className="rooms-head">
          <div>
            <h1 className="display rooms-title">Open Rooms</h1>
            <p className="rooms-sub">
              Jump straight into a live game with players on Whizard — or open a public room of your
              own.
            </p>
          </div>
          <div className="rooms-head-actions">
            <button
              type="button"
              className="btn"
              onClick={() => void load()}
              aria-label="Refresh open rooms"
            >
              <Icon name="clock" size={18} />
              Refresh
            </button>
            <button
              type="button"
              className="btn btn-gold"
              disabled={creating}
              onClick={startPublic}
            >
              <Icon name="plusCircle" size={18} />
              {creating ? "Opening…" : "Create Public Room"}
            </button>
          </div>
        </header>

        <div className="rooms-filters" role="tablist" aria-label="Filter by category">
          {GAME_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              className={`rooms-chip${group === g.id ? " active" : ""}`}
              onClick={() => setGroup(g.id)}
            >
              {g.icon && <Icon name={g.icon} size={15} />}
              {g.name}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="panel rooms-empty">
            <p className="muted">Looking for open rooms…</p>
          </div>
        ) : error ? (
          <div className="panel rooms-empty">
            <p className="error" role="alert">
              {error}
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="panel rooms-empty">
            <Icon name="users" size={34} />
            <h2>No public rooms open right now</h2>
            <p className="muted">
              Start a public room and let other players on Whizard jump in with you.
            </p>
            <button
              type="button"
              className="btn btn-gold"
              disabled={creating}
              onClick={startPublic}
            >
              <Icon name="plusCircle" size={18} />
              {creating ? "Opening…" : "Create Public Room"}
            </button>
          </div>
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
                      {r.phase === "lobby" ? "In Lobby" : "Live"}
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
                    <a className="btn btn-primary btn-block" {...linkTo(roomPath(r.code))}>
                      Join Room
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

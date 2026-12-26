import {
  type ActivityItem,
  type AdminOverview,
  type StatsEntry,
  type StatsRange,
} from "@whizard/protocol";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { fetchAdminActivity, fetchAdminOverview } from "../api";
import { CATALOG } from "../catalog";
import { countryFlag, countryName, formatNumber, formatPercent, timeAgo } from "../format";
import { topicName, topicStyle } from "../topics";
import { GamesChart } from "./GamesChart";
import {
  amountChange,
  countChange,
  KpiTiles,
  PanelHead,
  pointsChange,
  RankPanel,
  StatBox,
  useRefreshing,
  Bar,
  type KpiTile,
} from "./parts";

const OVERVIEW_REFRESH_MS = 60_000;
const ACTIVITY_REFRESH_MS = 15_000;

const gameName = (id: string) => CATALOG.find((g) => g.id === id)?.name ?? id;

export function Dashboard({
  range,
  onOpenReports,
}: {
  range: StatsRange;
  onOpenReports: (count: number) => void;
}) {
  const load = useCallback(() => fetchAdminOverview(range), [range]);
  const { data, error } = useRefreshing(load, OVERVIEW_REFRESH_MS);

  useEffect(() => {
    if (data) onOpenReports(data.openReports);
  }, [data, onOpenReports]);

  if (error && !data) {
    return (
      <p className="error" role="alert">
        Couldn’t load the dashboard. {error}
      </p>
    );
  }

  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      <Kpis data={data} range={range} />

      <section className="admin-panel span-8 chart-panel" aria-labelledby="chart-title">
        <PanelHead
          id="chart-title"
          title="Games played over time"
          subtitle="Finished games, each day"
        />
        <GamesChart days={data?.gamesPerDay ?? []} />
      </section>

      <LiveActivity />

      <RankPanel
        title="Most played games"
        entries={data?.games}
        label={gameName}
        art={(id) => CATALOG.find((g) => g.id === id)?.art}
        empty="No games finished yet."
      />
      <RankPanel
        title="Most played topics"
        entries={data?.topics}
        label={topicName}
        art={(id) => topicStyle(id).art}
        empty="No quiz games finished yet."
      />
      <PlayersPerRoom entries={data?.playersPerGame} />

      <Retention data={data} range={range} />
      <Countries entries={data?.countries} />
      <RoomBehaviour data={data} />
    </div>
  );
}

// KPIs ----------------------------------------------------------------------------------------

function Kpis({ data, range }: { data: AdminOverview | null; range: StatsRange }) {
  const k = data?.kpis;
  const tiles: Omit<KpiTile, "note">[] = [
    {
      label: "Games played",
      value: k ? formatNumber(k.gamesPlayed.value) : "–",
      change: k
        ? countChange(k.gamesPlayed.value, k.gamesPlayed.previous)
        : { text: "–", up: null },
    },
    {
      label: "Players",
      value: k ? formatNumber(k.uniquePlayers.value) : "–",
      change: k
        ? countChange(k.uniquePlayers.value, k.uniquePlayers.previous)
        : { text: "–", up: null },
    },
    {
      label: "Rooms created",
      value: k ? formatNumber(k.roomsCreated.value) : "–",
      change: k
        ? countChange(k.roomsCreated.value, k.roomsCreated.previous)
        : { text: "–", up: null },
    },
    {
      label: "Games finished",
      value: k?.completionRate.value != null ? formatPercent(k.completionRate.value, 1) : "–",
      change: k
        ? pointsChange(k.completionRate.value, k.completionRate.previous)
        : { text: "–", up: null },
    },
    {
      label: "Players per room",
      value: k?.avgPlayersPerRoom.value != null ? k.avgPlayersPerRoom.value.toFixed(1) : "–",
      change: k
        ? amountChange(k.avgPlayersPerRoom.value, k.avgPlayersPerRoom.previous)
        : { text: "–", up: null },
    },
  ];
  return <KpiTiles tiles={tiles.map((t) => ({ ...t, note: `vs previous ${range} days` }))} />;
}

// Live activity -------------------------------------------------------------------------------

const ACTIVITY: Record<
  ActivityItem["kind"],
  { title: string; detail: (d: ActivityItem["detail"]) => string }
> = {
  room_created: {
    title: "New room created",
    detail: (d) => (d.topic ? `${topicName(String(d.topic))} Quiz` : gameName(String(d.game))),
  },
  player_joined: {
    title: "Player joined",
    detail: (d) => `Room ${String(d.room ?? "")}`,
  },
  game_finished: {
    title: "Game completed",
    detail: (d) => {
      const players = Number(d.players ?? 0);
      const name = d.topic ? topicName(String(d.topic)) : gameName(String(d.game ?? "quiz"));
      return `${name} • ${players} ${players === 1 ? "player" : "players"}`;
    },
  },
  account_created: {
    title: "New user signed up",
    detail: (d) => (d.country ? `from ${countryName(String(d.country))}` : "New account"),
  },
};

function LiveActivity() {
  const { data } = useRefreshing(fetchAdminActivity, ACTIVITY_REFRESH_MS);
  const [all, setAll] = useState(false);
  const items = data ?? [];
  const shown = all ? items : items.slice(0, 5);
  return (
    <section className="admin-panel span-4 activity-panel" aria-labelledby="activity-title">
      <div className="admin-panel-head">
        <h2 id="activity-title">Live activity</h2>
        {items.length > 5 && (
          <button className="btn-link" onClick={() => setAll(!all)}>
            {all ? "Show less" : "View all"}
          </button>
        )}
      </div>
      {data && items.length === 0 ? (
        <p className="admin-empty">Nothing yet. New rooms, games and sign-ups show up here.</p>
      ) : (
        <ul className="activity-list">
          {shown.map((item, i) => {
            const look = ACTIVITY[item.kind];
            return (
              <li key={`${item.at}-${i}`}>
                <span className="activity-text">
                  <strong>{look.title}</strong>
                  <span>{look.detail(item.detail)}</span>
                </span>
                <time dateTime={new Date(item.at).toISOString()}>{timeAgo(item.at)}</time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// Ranked lists --------------------------------------------------------------------------------

const SIZE_LABELS: Record<string, string> = {
  "2": "2 players",
  "3-5": "3–5 players",
  "6-10": "6–10 players",
  "11+": "11+ players",
};

function PlayersPerRoom({ entries }: { entries: StatsEntry[] | undefined }) {
  const total = (entries ?? []).reduce((sum, e) => sum + e.count, 0);
  return (
    <section className="admin-panel span-4" aria-labelledby="size-title">
      <PanelHead id="size-title" title="Room sizes" />
      {entries && total === 0 ? (
        <p className="admin-empty">No games with friends yet.</p>
      ) : (
        <ul className="share-list plain">
          {(entries ?? []).map((e) => (
            <li key={e.name}>
              <span className="share-name">{SIZE_LABELS[e.name] ?? e.name}</span>
              <Bar share={total ? e.count / total : 0} />
              <span className="share-value">{total ? formatPercent(e.count / total) : "–"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Retention -----------------------------------------------------------------------------------

function Retention({ data, range }: { data: AdminOverview | null; range: StatsRange }) {
  const r = data?.retention;
  const rows: [string, number | null | undefined][] = [
    ["Day 1", r?.day1],
    ["Day 7", r?.day7],
    ["Day 30", r?.day30],
  ];
  return (
    <section className="admin-panel span-4" aria-labelledby="retention-title">
      <PanelHead
        id="retention-title"
        title="Coming back"
        subtitle={`Players whose first game was in the last ${range} days, and how many came back within 1, 7 and 30 days.`}
      />
      <div className="retention">
        <StatBox
          label="New players"
          value={r ? formatNumber(r.newPlayers.value) : "–"}
          change={r ? countChange(r.newPlayers.value, r.newPlayers.previous) : undefined}
        />
        <StatBox
          label="Returning players"
          value={r ? formatNumber(r.returningPlayers.value) : "–"}
          change={
            r ? countChange(r.returningPlayers.value, r.returningPlayers.previous) : undefined
          }
        />
        <ul className="share-list retention-days">
          {rows.map(([label, value]) => (
            <li key={label}>
              <span className="share-name">{label}</span>
              <Bar share={value ?? 0} />
              <span className="share-value">{value == null ? "–" : formatPercent(value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// Countries and rooms -------------------------------------------------------------------------

function Countries({ entries }: { entries: StatsEntry[] | undefined }) {
  const total = (entries ?? []).reduce((sum, e) => sum + e.count, 0);
  return (
    <section className="admin-panel span-4" aria-labelledby="countries-title">
      <PanelHead id="countries-title" title="Where players came from" />
      {entries && total === 0 ? (
        <p className="admin-empty">No new visitors in this period.</p>
      ) : (
        <ul className="share-list">
          {(entries ?? []).map((e) => (
            <li key={e.name}>
              <span className="flag" aria-hidden="true">
                {countryFlag(e.name) || "🌍"}
              </span>
              <span className="share-name">{countryName(e.name)}</span>
              <Bar share={total ? e.count / total : 0} />
              <span className="share-value">{formatPercent(e.count / total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RoomBehaviour({ data }: { data: AdminOverview | null }) {
  const r = data?.rooms;
  const pct = (v: number | null | undefined, digits = 0): ReactNode =>
    v == null ? "–" : formatPercent(v, digits);
  return (
    <section className="admin-panel span-4" aria-labelledby="rooms-title">
      <PanelHead id="rooms-title" title="Rooms" />
      <div className="room-stats">
        <StatBox
          label="Invites per room"
          value={r?.invitesPerRoom == null ? "–" : r.invitesPerRoom.toFixed(1)}
        />
        <StatBox label="Join rate" value={String(pct(r?.joinRate))} />
        <StatBox label="Rematch rate" value={String(pct(r?.rematchRate, 1))} />
      </div>
      <p className="solo-rooms">
        <span>Nobody else joined</span>
        <strong>{pct(r?.soloRate)}</strong>
      </p>
    </section>
  );
}

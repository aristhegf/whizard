import { countryName } from "../format";
import type { StatsEntry } from "@whizard/protocol";
import { useEffect, type ReactNode } from "react";
import { formatNumber, formatPercent } from "../format";
import { useLoaded } from "../ui/common";

// Shared pieces of the admin pages.

/** Refetches every `ms` while the page is open. */
export function useRefreshing<T>(load: () => Promise<T>, ms: number) {
  const result = useLoaded(load);
  const { reload } = result;
  useEffect(() => {
    const timer = setInterval(reload, ms);
    return () => clearInterval(timer);
  }, [reload, ms]);
  return result;
}

export type Change = { text: string; up: boolean | null };

export function countChange(value: number, previous: number): Change {
  if (previous === 0) return value > 0 ? { text: "New", up: true } : { text: "–", up: null };
  const pct = (value - previous) / previous;
  return { text: formatPercent(Math.abs(pct)), up: pct >= 0 };
}

export function pointsChange(value: number | null, previous: number | null): Change {
  if (value === null || previous === null) return { text: "–", up: null };
  const diff = (value - previous) * 100;
  return { text: `${Math.abs(diff).toFixed(1)}%`, up: diff >= 0 };
}

export function amountChange(value: number | null, previous: number | null): Change {
  if (value === null || previous === null) return { text: "–", up: null };
  const diff = value - previous;
  return { text: Math.abs(diff).toFixed(1), up: diff >= 0 };
}

export interface KpiTile {
  label: string;
  value: string;
  change?: Change;
  /** Under the number, e.g. "vs previous 30 days". */
  note: string;
}

/** Up or down since the period before. */
function ChangeText({ change }: { change: Change }) {
  return (
    <span className={`admin-change${change.up === false ? " down" : ""}`}>
      {change.up !== null && <span aria-hidden="true">{change.up ? "↑" : "↓"}</span>} {change.text}
    </span>
  );
}

/** The page's headline numbers, side by side on the purple tray. */
export function KpiTiles({ tiles }: { tiles: KpiTile[] }) {
  return (
    <dl className="admin-kpis">
      {tiles.map((t) => (
        <div key={t.label} className="admin-kpi">
          <dt>{t.label}</dt>
          <dd>{t.value}</dd>
          <p className="admin-vs">
            {t.change && t.change.up !== null && <ChangeText change={t.change} />}{" "}
            {t.change?.up === null ? "nothing earlier to compare" : t.note}
          </p>
        </div>
      ))}
    </dl>
  );
}

/** A panel's title row, with anything else (a switch, a button) on the right. */
export function PanelHead({
  id,
  title,
  subtitle,
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="admin-panel-head">
      <div>
        <h2 id={id}>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function RankPanel({
  title,
  entries,
  label,
  art,
  empty,
}: {
  title: string;
  entries: StatsEntry[] | undefined;
  label: (id: string) => string;
  art?: (id: string) => string | undefined;
  empty: string;
}) {
  const top = entries?.[0]?.count ?? 0;
  return (
    <section className="admin-panel span-4" aria-label={title}>
      <PanelHead title={title} />
      {entries && entries.length === 0 ? (
        <p className="admin-empty">{empty}</p>
      ) : (
        <ol className={art ? "rank-list" : "rank-list no-art"}>
          {(entries ?? []).map((e, i) => (
            <li key={e.name}>
              <span className="rank">{i + 1}</span>
              {art && (
                <span className="rank-art">
                  {art(e.name) && <img src={art(e.name)} alt="" loading="lazy" />}
                </span>
              )}
              <span className="rank-name">{label(e.name)}</span>
              <Bar share={top ? e.count / top : 0} />
              <span className="rank-count">{formatNumber(e.count)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Bar({ share }: { share: number }) {
  return (
    <span className="admin-bar" aria-hidden="true">
      <span style={{ width: `${Math.max(share > 0 ? 3 : 0, share * 100)}%` }} />
    </span>
  );
}

export function StatBox({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change?: Change;
}) {
  return (
    <div className="stat-box">
      <span className="stat-box-label">{label}</span>
      <strong className="stat-box-value">{value}</strong>
      {change && <ChangeText change={change} />}
    </div>
  );
}

/** Narrows a list to one country's, or to General. `countries` are the ones with something. */
export function CountryFilter({
  value,
  countries,
  onChange,
}: {
  value: string;
  countries: readonly string[];
  /** A country's code, "general", or "" for all. */
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="sr-only">Country</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All countries</option>
        <option value="general">General</option>
        {[...new Set([...countries, ...(value && value !== "general" ? [value] : [])])].map(
          (code) => (
            <option key={code} value={code}>
              {countryName(code)}
            </option>
          ),
        )}
      </select>
    </label>
  );
}

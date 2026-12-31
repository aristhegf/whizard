import { COUNTRIES_MAX, COUNTRY_CODES } from "@whizard/game-core";
import { useState } from "react";
import { countryFlag, countryName } from "../format";
import { BottomSheet } from "./BottomSheet";
import { Icon } from "./Icon";

/** Every country, A to Z. */
export const COUNTRIES: readonly { code: string; name: string }[] = COUNTRY_CODES.map((code) => ({
  code,
  name: countryName(code),
})).sort((a, b) => a.name.localeCompare(b.name));

/** "General", "Nigeria", "Nigeria + United States", "3 countries". */
export function countriesLabel(countries: readonly string[]): string {
  if (countries.length === 0) return "General";
  return countries.length <= 2
    ? countries.map(countryName).join(" + ")
    : `${countries.length} countries`;
}

/**
 * The pop-up to tick countries in, or none for General. What's on when it opens is at the top,
 * so it's quick to take off; nothing changes until Done.
 */
export function CountryPicker({
  title,
  picked,
  onPick,
  onClose,
}: {
  title: string;
  picked: readonly string[];
  onPick: (countries: string[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<readonly string[]>(picked);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = [
    ...COUNTRIES.filter((c) => picked.includes(c.code)),
    ...COUNTRIES.filter((c) => !picked.includes(c.code)),
  ].filter((c) => c.name.toLowerCase().includes(needle) || c.code.toLowerCase() === needle);
  const full = chosen.length >= COUNTRIES_MAX;
  const row = (key: string, on: boolean, name: string, flag: string, toggle: () => void) => (
    <li key={key}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        disabled={!on && full && key !== "general"}
        onClick={toggle}
      >
        <span className="country-tick" aria-hidden="true">
          {on && <Icon name="check" size={16} stroke={3} />}
        </span>
        <span aria-hidden="true">{flag}</span>
        <strong>{name}</strong>
      </button>
    </li>
  );
  return (
    <BottomSheet
      labelledBy="country-picker-title"
      className="country-sheet"
      onClose={onClose}
      header={(close) => (
        <div className="country-head">
          <h2 id="country-picker-title">{title}</h2>
          <button type="button" className="btn icon-btn" aria-label="Close" onClick={close}>
            <Icon name="close" size={20} />
          </button>
        </div>
      )}
    >
      {(close) => (
        <>
          <input
            className="country-search"
            type="search"
            aria-label="Search countries"
            placeholder="Search countries"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ul className="country-options">
            {!needle && row("general", chosen.length === 0, "General", "🌍", () => setChosen([]))}
            {shown.map(({ code, name }) =>
              row(code, chosen.includes(code), name, countryFlag(code), () =>
                setChosen((now) =>
                  now.includes(code) ? now.filter((c) => c !== code) : [...now, code],
                ),
              ),
            )}
            {shown.length === 0 && <li className="muted">No country by that name.</li>}
          </ul>
          <button
            type="button"
            className="btn btn-primary country-done"
            onClick={() => {
              onPick([...chosen]);
              close();
            }}
          >
            Done
          </button>
        </>
      )}
    </BottomSheet>
  );
}

/** The countries as a button that opens the pop-up to change them. */
export function CountryButton({
  id,
  title,
  label,
  countries,
  text = countriesLabel(countries),
  disabled = false,
  className,
  onPick,
}: {
  id?: string;
  title: string;
  /** What it's for, for screen readers. */
  label: string;
  countries: readonly string[];
  text?: string;
  disabled?: boolean;
  className: string;
  onPick: (countries: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        id={id}
        className={className}
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {text}
      </button>
      {open && (
        <CountryPicker
          title={title}
          picked={countries}
          onPick={(next) => {
            if (next.join() !== countries.join()) onPick(next);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

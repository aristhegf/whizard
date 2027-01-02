import { COUNTRIES_MAX, COUNTRY_CODES, GENERAL } from "@whizard/game-core";
import { useState } from "react";
import { countryFlag, countryName } from "../format";
import { BottomSheet } from "./BottomSheet";
import { Icon } from "./Icon";

/** Every country, A to Z. */
export const COUNTRIES: readonly { code: string; name: string }[] = COUNTRY_CODES.map((code) => ({
  code,
  name: countryName(code),
})).sort((a, b) => a.name.localeCompare(b.name));

/** "General", "Nigeria", "Nigeria + United States", "3 countries", "United States + General". */
export function countriesLabel(countries: readonly string[]): string {
  const real = countries.filter((c) => c !== GENERAL);
  if (real.length === 0) return "General";
  const label = real.length <= 2 ? real.map(countryName).join(" + ") : `${real.length} countries`;
  return real.length < countries.length ? `${label} + General` : label;
}

/**
 * The pop-up to tick countries in, or none for General. What's on when it opens is at the top,
 * so it's quick to take off; nothing changes until Done. With `both`, General is a tick like
 * any other, so someone can be a country's and known everywhere too.
 */
export function CountryPicker({
  title,
  picked,
  both,
  onPick,
  onClose,
}: {
  title: string;
  picked: readonly string[];
  both: boolean;
  onPick: (countries: string[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<readonly string[]>(
    both && picked.length === 0 ? [GENERAL] : picked,
  );
  const real = chosen.filter((c) => c !== GENERAL);
  const toggle = (code: string) =>
    setChosen((now) => (now.includes(code) ? now.filter((c) => c !== code) : [...now, code]));
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = [
    ...COUNTRIES.filter((c) => picked.includes(c.code)),
    ...COUNTRIES.filter((c) => !picked.includes(c.code)),
  ].filter((c) => c.name.toLowerCase().includes(needle) || c.code.toLowerCase() === needle);
  const full = real.length >= COUNTRIES_MAX;
  const row = (key: string, on: boolean, name: string, flag: string, press: () => void) => (
    <li key={key}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        disabled={!on && full && key !== GENERAL}
        onClick={press}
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
            {!needle &&
              row(
                GENERAL,
                both ? chosen.includes(GENERAL) : chosen.length === 0,
                "General",
                "🌍",
                () => (both ? toggle(GENERAL) : setChosen([])),
              )}
            {shown.map(({ code, name }) =>
              row(code, chosen.includes(code), name, countryFlag(code), () => toggle(code)),
            )}
            {shown.length === 0 && <li className="muted">No country by that name.</li>}
          </ul>
          <button
            type="button"
            className="btn btn-primary country-done"
            onClick={() => {
              // With no country, it's General whichever way it was left.
              onPick(real.length > 0 ? [...chosen] : []);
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
  both = false,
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
  /** Whether General can be ticked beside countries. */
  both?: boolean;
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
          both={both}
          onPick={(next) => {
            if (next.join() !== countries.join()) onPick(next);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

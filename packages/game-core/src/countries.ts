/**
 * Countries, for questions and people that are better known in some places than others. An item
 * with no countries is General: known everywhere, and played everywhere. Someone can be both: known
 * everywhere, and one of their country's own (Barack Obama is General and the USA's).
 */

/** In a list with countries: General as well. A list with nothing in it is General only. */
export const GENERAL = "general";

/** Every ISO 3166-1 alpha-2 code. Names come from the browser (`Intl.DisplayNames`). */
export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS " +
  "BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE " +
  "EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM " +
  "HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC " +
  "LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA " +
  "NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO " +
  "TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const KNOWN: ReadonlySet<string> = new Set(COUNTRY_CODES);

export const isCountry = (value: unknown): value is string =>
  typeof value === "string" && KNOWN.has(value);

/** The most countries one room, question or person can have. */
export const COUNTRIES_MAX = 12;

/** Whether this is a list of real countries, all different, that isn't too long. */
export const isCountryList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= COUNTRIES_MAX &&
  value.every(isCountry) &&
  new Set(value).size === value.length;

/** Whether this is a list of countries for an item, which may have General in it beside them. */
export const isPlaceList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  isCountryList(value.filter((v) => v !== GENERAL)) &&
  !(value.length === 1 && value[0] === GENERAL) &&
  new Set(value).size === value.length;

/** Whether an item is known everywhere, whether or not it's also for some countries. */
export const isGeneral = (item: { countries?: readonly string[] | undefined }): boolean =>
  !item.countries?.length || item.countries.includes(GENERAL);

/** Whether an item can be played in a room of these countries: it's General, or shares one. */
export const playsIn = (
  item: { countries?: readonly string[] | undefined },
  countries: readonly string[],
): boolean => isGeneral(item) || !!item.countries?.some((c) => countries.includes(c));

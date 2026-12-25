import { isCreatureAvatar, type CreatureField } from "@whizard/protocol";
import { useState, type CSSProperties } from "react";
import { updateAccount, useAccount } from "../account";
import { navigate } from "../router";
import { loadAvatar, loadMyAvatar, saveAvatar, saveMyAvatar } from "../storage";
import { TopLayout } from "../ui/Chrome";
import { useAction } from "../ui/common";
import { isAvatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import {
  CREATURE_PALETTES,
  CREATURE_PARTS,
  creatureOption,
  creatureSwatch,
  decodeCreature,
  DEFAULT_CREATURE,
  encodeCreature,
  randomCreature,
  type Creature,
  type CreatureCategory,
  type CreatureOption,
  type CreaturePalette,
} from "./creature";
import { useAvatarPicture, type View } from "./render";
import { SAMPLES } from "./samples";

// "Build your Whizard": the creature is the hero on its stage, with a wardrobe of creature beside it.
// Every choice is shown on the player's own creature.

// Close-ups, so small creature like eyes are easy to compare.
const EYES: View = { x: 282, y: 240, size: 460 };
const MOUTH: View = { x: 332, y: 395, size: 360 };
const FACE: View = { x: 172, y: 170, size: 680 };
const BODY: View = { x: 132, y: 270, size: 760 };

type Row =
  | {
      kind: "options";
      field: CreatureField & CreatureCategory;
      label?: string;
      view?: View;
    }
  | {
      kind: "colours";
      field: CreatureField;
      palette: CreaturePalette;
      label: string;
      /** Only shown when the option picked for this part takes a colour. */
      of?: CreatureField & CreatureCategory;
    };

interface Tab {
  id: string;
  label: string;
  /** The close-up of the player's creature on the tab; without one, the whole of it. */
  view?: View;
  rows: Row[];
}

const TABS: Tab[] = [
  {
    id: "creature",
    label: "Creature",
    rows: [
      { kind: "colours", field: "colour", palette: "skin", label: "Creature colour" },
      { kind: "options", field: "shape", label: "Head shape" },
      { kind: "options", field: "kind", label: "Creature" },
    ],
  },
  {
    id: "eyes",
    label: "Eyes",
    view: EYES,
    rows: [
      { kind: "options", field: "eyes", label: "Eyes", view: EYES },
      { kind: "colours", field: "eyeColour", palette: "eyes", label: "Eye colour", of: "eyes" },
      { kind: "options", field: "brows", label: "Eyebrows", view: EYES },
    ],
  },
  {
    id: "mouth",
    label: "Mouth",
    view: MOUTH,
    rows: [{ kind: "options", field: "mouth", view: MOUTH }],
  },
  {
    id: "markings",
    label: "Markings",
    view: FACE,
    rows: [
      { kind: "options", field: "cheeks", label: "Cheeks", view: FACE },
      { kind: "options", field: "pattern", label: "Pattern", view: BODY },
    ],
  },
  {
    id: "hats",
    label: "Hats",
    rows: [
      { kind: "options", field: "hat" },
      { kind: "colours", field: "hatColour", palette: "clothes", label: "Hat colour", of: "hat" },
    ],
  },
  {
    id: "glasses",
    label: "Glasses",
    view: EYES,
    rows: [{ kind: "options", field: "glasses", view: FACE }],
  },
  {
    id: "outfit",
    label: "Outfit",
    view: BODY,
    rows: [
      { kind: "options", field: "outfit", view: BODY },
      {
        kind: "colours",
        field: "outfitColour",
        palette: "clothes",
        label: "Outfit colour",
        of: "outfit",
      },
    ],
  },
  {
    id: "background",
    label: "Colour",
    rows: [{ kind: "colours", field: "background", palette: "background", label: "Background" }],
  },
];

const rowShows = (row: Row, creature: Creature) =>
  row.kind === "options" || !row.of || creatureOption(row.of, creature[row.of]).coloured === true;

/** Where Save and Cancel go: the page that opened the creator, if it's one of ours. */
function backPath(): string {
  const back = new URLSearchParams(location.search).get("back");
  return back && back.startsWith("/") && !back.startsWith("//") ? back : "/account";
}

function startingCreature(avatar: string | null | undefined): Creature {
  if (isCreatureAvatar(avatar)) return decodeCreature(avatar);
  const mine = loadMyAvatar();
  if (isCreatureAvatar(mine)) return decodeCreature(mine);
  // Their first: from the ready-made one they picked, so it's theirs to change.
  const from = new URLSearchParams(location.search).get("from") ?? avatar;
  return isAvatar(from) ? SAMPLES[from] : DEFAULT_CREATURE;
}

export function AvatarCreator() {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  return (
    <TopLayout active="profile" className="account-page avatar-page" column>
      {account.status === "loading" ? null : (
        <Builder start={startingCreature(user?.avatar ?? loadAvatar())} signedIn={user !== null} />
      )}
    </TopLayout>
  );
}

function Builder({ start, signedIn }: { start: Creature; signedIn: boolean }) {
  const [creature, setCreature] = useState(start);
  const [tabId, setTabId] = useState(TABS[0]!.id);
  const saving = useAction();
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[0]!;
  const code = encodeCreature(creature);
  const set = (field: CreatureField, id: string) => setCreature((p) => ({ ...p, [field]: id }));
  const back = backPath();
  const stage = {
    "--stage": creatureSwatch("background", creature.background).colour,
  } as CSSProperties;

  const save = () =>
    saving.run(async () => {
      saveMyAvatar(code);
      saveAvatar(code);
      if (signedIn) await updateAccount({ avatar: code });
      navigate(back);
    });

  return (
    <div className="builder">
      <section className="builder-stage" style={stage} aria-labelledby="builder-title">
        <h1 className="builder-title" id="builder-title">
          Build your <span>Whizard</span>
        </h1>
        <div className="builder-hero">
          <Picture code={code} size={300} className="builder-picture" label="Your avatar" />
        </div>
        <div className="builder-actions">
          <button
            type="button"
            className="btn builder-dice"
            onClick={() => setCreature(randomCreature())}
          >
            <Icon name="repeat" size={20} />
            Surprise me
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving.busy}
            onClick={() => void save()}
          >
            {saving.busy ? "Saving…" : "Save my Whizard"}
          </button>
        </div>
        {saving.error && (
          <p className="error" role="alert">
            {saving.error}
          </p>
        )}
        <button type="button" className="builder-cancel" onClick={() => navigate(back)}>
          Cancel
        </button>
      </section>

      <section className="builder-wardrobe" aria-label="Wardrobe">
        <div className="wardrobe-rail" role="tablist" aria-label="Parts">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`builder-tab-${t.id}`}
              aria-selected={t.id === tab.id}
              aria-controls="builder-panel"
              onClick={() => setTabId(t.id)}
            >
              {t.id === "background" ? (
                <i
                  className="rail-swatch"
                  style={{ background: creatureSwatch("background", creature.background).colour }}
                />
              ) : (
                <Picture code={code} size={48} view={t.view} />
              )}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div
          className="wardrobe-panel"
          id="builder-panel"
          role="tabpanel"
          aria-labelledby={`builder-tab-${tab.id}`}
        >
          {tab.rows
            .filter((row) => rowShows(row, creature))
            .map((row) =>
              row.kind === "colours" ? (
                <Colours
                  key={row.field}
                  row={row}
                  value={creature[row.field]}
                  onPick={(id) => set(row.field, id)}
                />
              ) : (
                <Options
                  key={row.field}
                  row={row}
                  label={row.label ?? tab.label}
                  creature={creature}
                  onPick={(id) => set(row.field, id)}
                />
              ),
            )}
        </div>
      </section>
    </div>
  );
}

const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

function Picture({
  code,
  size,
  view,
  className,
  label = "",
}: {
  code: string;
  size: number;
  view?: View;
  className?: string;
  label?: string;
}) {
  const url = useAvatarPicture(code, size, undefined, view);
  return (
    <img
      className={className}
      src={url ?? BLANK}
      alt={label}
      width={size}
      height={size}
      data-avatar={url ? code : undefined}
    />
  );
}

function Options({
  row,
  label,
  creature,
  onPick,
}: {
  row: Extract<Row, { kind: "options" }>;
  label: string;
  creature: Creature;
  onPick: (id: string) => void;
}) {
  const options = CREATURE_PARTS[row.field];
  const grid = (list: readonly CreatureOption[]) => (
    <div className="wardrobe-options">
      {list.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={creature[row.field] === option.id}
          aria-label={option.name}
          onClick={() => onPick(option.id)}
        >
          <Picture
            code={encodeCreature({ ...creature, [row.field]: option.id })}
            size={88}
            view={row.view}
          />
          <span>{option.name}</span>
        </button>
      ))}
    </div>
  );
  const nigerian = options.filter((o) => o.nigerian);
  return (
    <div className="wardrobe-row" role="radiogroup" aria-label={label}>
      {row.label && <h2 className="wardrobe-label">{row.label}</h2>}
      {grid(options.filter((o) => !o.nigerian))}
      {nigerian.length > 0 && (
        <>
          <h2 className="wardrobe-label">Nigerian</h2>
          {grid(nigerian)}
        </>
      )}
    </div>
  );
}

function Colours({
  row,
  value,
  onPick,
}: {
  row: Extract<Row, { kind: "colours" }>;
  value: string;
  onPick: (id: string) => void;
}) {
  const labelId = `builder-${row.field}`;
  return (
    <div className="wardrobe-row">
      <h2 className="wardrobe-label" id={labelId}>
        {row.label}
      </h2>
      <div className="wardrobe-swatches" role="radiogroup" aria-labelledby={labelId}>
        {CREATURE_PALETTES[row.palette].map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            role="radio"
            aria-checked={value === swatch.id}
            aria-label={swatch.name}
            title={swatch.name}
            style={{ "--swatch": swatch.colour } as CSSProperties}
            onClick={() => onPick(swatch.id)}
          />
        ))}
      </div>
    </div>
  );
}

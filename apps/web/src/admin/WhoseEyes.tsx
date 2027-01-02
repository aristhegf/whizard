import {
  GENERAL,
  WHOSE_EYES_DIFFICULTIES,
  isGeneral,
  type WhoseEyesDifficulty,
} from "@whizard/game-core";
import type { StaffPermission } from "@whizard/protocol";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import {
  addWhoseEyesCategory,
  addWhoseEyesPerson,
  deleteWhoseEyesCategory,
  renameWhoseEyesCategory,
  addWhoseEyesPhoto,
  deleteWhoseEyesPerson,
  deleteWhoseEyesPhoto,
  setWhoseEyesCountries,
  setWhoseEyesDifficulty,
  updateWhoseEyesExtraPhoto,
  updateWhoseEyesNames,
  moveWhoseEyesPerson,
  updateWhoseEyesPrimaryPhoto,
  fetchAdminWhoseEyes,
  type AdminWhoseEyesPerson,
  type WhoseEyesCategory,
} from "../api";
import { whoseEyesDifficultyName } from "../games/whoseEyes/categories";
import { zip } from "../sounds";
import { errorText } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import {
  EYES_SIZE,
  PHOTO_ASPECT,
  PHOTO_SIZE,
  eyesBoxAt,
  eyesBoxFromEyes,
  eyesSize,
  eyesWidthAt,
  initialEyesBox,
  photoBoxAt,
  photoBoxFor,
  type Box,
} from "./eyesCrop";
import { findEyes } from "./faceDetect";
import { CountryButton } from "../ui/CountryPicker";
import { CountryFilter, PanelHead } from "./parts";
import { ZipSlider } from "./ZipSlider";

/**
 * A photo the admin picked, decoded, with the eyes box in its own pixels: first a guess, then
 * where the face detector found the eyes, unless the admin has already moved it.
 */
interface Picked {
  url: string;
  image: HTMLImageElement;
  eyes: Box;
  /** Looking for the face; the eyes were found; or no face was found, so it's the guess. */
  found: "looking" | "eyes" | "guess";
  /** The admin has moved or resized the box: the detector mustn't move it after that. */
  moved: boolean;
  /**
   * The 4:5 reveal photo, once the admin has moved or resized it; until then (null) it's framed
   * around the eyes and follows them.
   */
  photo: Box | null;
}

/** The reveal photo's box: where the admin put it, or framed around the eyes. */
const photoOf = (picked: Picked): Box =>
  picked.photo ?? photoBoxFor(picked.eyes, picked.image.naturalWidth, picked.image.naturalHeight);

interface Draft {
  topic: string;
  name: string;
  also: string;
  difficulty: WhoseEyesDifficulty | null;
  countries: string[];
}

const emptyDraft = (topic: string, countries: string[] = []): Draft => ({
  topic,
  name: "",
  also: "",
  difficulty: null,
  countries,
});

/** Cuts one box out of the photo at a fixed size, as WebP, or JPEG where WebP can't be made. */
async function cut(image: HTMLImageElement, box: Box, size: typeof EYES_SIZE): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can’t crop pictures right now.");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, size.width, size.height);
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  let blob = await encode("image/webp");
  // Safari makes a PNG when asked for a WebP; the server takes JPEG instead.
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("This browser couldn’t save the cropped picture.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function loadImage(file: File): Promise<Picked> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      resolve({
        url,
        image,
        eyes: initialEyesBox(image.naturalWidth, image.naturalHeight),
        found: "looking",
        moved: false,
        photo: null,
      });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn’t a picture this browser can open."));
    };
    image.src = url;
  });
}

/** Loads an already-uploaded reveal photo by URL so it can be re-cropped in the popup. */
function loadImageUrl(url: string): Promise<Picked> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const w = image.naturalWidth;
      const h = image.naturalHeight;
      resolve({
        url,
        image,
        eyes: initialEyesBox(w, h),
        found: "looking",
        moved: false,
        photo: { x: 0, y: 0, width: w, height: h },
      });
    };
    image.onerror = () => reject(new Error("Couldn’t load that photo."));
    image.src = url;
  });
}

/**
 * `/admin/whose-eyes`: the famous people in Whose Eyes?, and adding more with a photo. Staff see
 * only the controls for what they may do (`can`); an admin sees them all.
 */
export function WhoseEyes({ can }: { can: readonly StaffPermission[] }) {
  const canAdd = can.includes("whose-eyes:photos");
  const canMake = can.includes("whose-eyes:categories");
  const canRename = can.includes("whose-eyes:rename");
  const canGrade = can.includes("whose-eyes:difficulty");
  const canPlace = can.includes("whose-eyes:country");
  const canMove = can.includes("whose-eyes:move");
  const canName = can.includes("whose-eyes:names");
  const canRemove = can.includes("whose-eyes:remove");
  const [topics, setTopics] = useState<WhoseEyesCategory[]>([]);
  const [people, setPeople] = useState<AdminWhoseEyesPerson[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft("nigerian-music"));
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [showing, setShowing] = useState("nigerian-music");
  // A country's code, "general", or "" for everyone.
  const [country, setCountry] = useState("");
  // Adding photos to someone already in, by their id; null while adding a new person.
  const [forId, setForId] = useState<string | null>(null);
  const forPerson = forId ? (people.find((p) => p.id === forId) ?? null) : null;
  const formTop = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const reload = () =>
    fetchAdminWhoseEyes()
      .then((body) => {
        setTopics(body.topics);
        setPeople(body.people);
        setLoadError(null);
      })
      .catch((cause: unknown) => setLoadError(errorText(cause)));
  useEffect(() => void reload(), []);
  // A new photo (or none) frees the last one's preview; moving the box keeps it.
  const pickedUrl = picked?.url;
  useEffect(() => {
    if (!pickedUrl) return;
    return () => URL.revokeObjectURL(pickedUrl);
  }, [pickedUrl]);

  const choose = async (chosen: File | null) => {
    if (!chosen) return;
    setProblem(null);
    setSaved(null);
    let photo: Picked;
    try {
      photo = await loadImage(chosen);
    } catch (cause) {
      setProblem(errorText(cause));
      return;
    }
    setPicked(photo);
    // Then straight onto the eyes, unless the admin got there first.
    const eyes = await findEyes(photo.image);
    const { naturalWidth: w, naturalHeight: h } = photo.image;
    setPicked((now) => {
      if (now?.url !== photo.url) return now;
      if (!eyes) return { ...now, found: "guess" };
      return now.moved
        ? { ...now, found: "eyes" }
        : { ...now, found: "eyes", eyes: eyesBoxFromEyes(eyes[0], eyes[1], w, h) };
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!picked) {
      setProblem("Choose a photo first.");
      return;
    }
    setBusy(true);
    setProblem(null);
    setSaved(null);
    try {
      const { image, eyes } = picked;
      const photoBox = photoOf(picked);
      const [eyesData, photoData] = await Promise.all([
        cut(image, eyes, EYES_SIZE),
        cut(image, photoBox, PHOTO_SIZE),
      ]);
      if (forPerson) {
        await addWhoseEyesPhoto(forPerson.id, { eyes: eyesData, photo: photoData });
        setSaved(`Photo added. Games now pick from all of ${forPerson.name}’s photos.`);
      } else {
        const { added, person } = await addWhoseEyesPerson({
          topic: draft.topic,
          name: draft.name.trim(),
          also: draft.also
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          ...(draft.difficulty && { difficulty: draft.difficulty }),
          countries: draft.countries,
          eyes: eyesData,
          photo: photoData,
        });
        // The next one is often from the same place.
        setDraft(emptyDraft(draft.topic, draft.countries));
        setShowing(person.topic);
        if (added === "photo") {
          // Already in: the photo went to them. Show them, with all their photos.
          setForId(person.id);
          setSaved(`${person.name} was already in, so the photo was added to them.`);
        } else {
          setSaved(`${person.name} added. They’re in new games straight away.`);
        }
      }
      setPicked(null);
      if (file.current) file.current.value = "";
      void reload();
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const set = (key: "topic" | "name" | "also") => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  /** Switches the form between adding a new person and adding photos of someone already in. */
  const addingTo = (id: string | null) => {
    setForId(id);
    setPicked(null);
    setProblem(null);
    setSaved(null);
    if (file.current) file.current.value = "";
    formTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  // A to Z, starter set and uploads together, so anyone is easy to find.
  const fits = (p: AdminWhoseEyesPerson) =>
    !country || (country === GENERAL ? isGeneral(p) : !!p.countries?.includes(country));
  const listed = people.filter(fits);
  const inTopic = listed
    .filter((p) => p.topic === showing)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  const newCategory = canMake && (
    <CategoryName
      open="New category"
      icon="plus"
      label="New category’s name"
      action="Create"
      save={addWhoseEyesCategory}
      onSaved={(made) => {
        setTopics((now) => [...now, made]);
        setDraft((d) => ({ ...d, topic: made.id }));
        setShowing(made.id);
      }}
    />
  );
  const shown = topics.find((t) => t.id === showing);
  const ungraded = inTopic.filter((p) => !p.difficulty).length;

  return (
    <div className="admin-grid eyes-admin">
      <section
        ref={formTop}
        hidden={!canAdd && !forPerson}
        className="admin-panel on-tray eyes-form"
        aria-labelledby="eyes-form-title"
      >
        <PanelHead id="eyes-form-title" title={forPerson ? forPerson.name : "Add a person"}>
          {forPerson && canAdd && (
            <button type="button" className="btn btn-small" onClick={() => addingTo(null)}>
              <Icon name="plus" size={16} />
              New person
            </button>
          )}
        </PanelHead>
        {forPerson && (
          <PersonPhotos
            person={forPerson}
            topics={topics}
            canAdd={canAdd}
            canMove={canMove}
            canName={canName}
            canRemove={canRemove}
            onChange={reload}
            onMoved={(topic) => {
              setShowing(topic);
              return reload();
            }}
          />
        )}
        <form className="question-form" hidden={!canAdd} onSubmit={(e) => void submit(e)}>
          {!forPerson && (
            <label className="form-field">
              <span className="form-label">Category</span>
              <select value={draft.topic} onChange={(e) => set("topic")(e.target.value)}>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!forPerson && newCategory}
          <PhotoPicker input={file} picked={picked !== null} onChoose={(f) => void choose(f)} />
          {picked && (
            <Cropper
              picked={picked}
              onEyes={(eyes) => setPicked((now) => now && { ...now, eyes, moved: true })}
              onPhoto={(photo) => setPicked((now) => now && { ...now, photo })}
            />
          )}
          {picked && (
            <p className="admin-note">
              Players see the gold box, then the dashed photo as the answer. Drag either one to move
              it. To resize the gold box, pull the slider up for smaller or down for bigger, or
              pinch the photo. To resize the dashed photo, drag its corner.
            </p>
          )}
          {!forPerson && (
            <>
              <label className="form-field">
                <span className="form-label">Name</span>
                <input
                  value={draft.name}
                  maxLength={60}
                  required
                  placeholder="Burna Boy"
                  onChange={(e) => set("name")(e.target.value)}
                />
              </label>
              <label className="form-field">
                <span className="form-label">Other names that count</span>
                <input
                  aria-describedby="eyes-also-hint"
                  value={draft.also}
                  placeholder="Damini Ogulu, Odogwu"
                  onChange={(e) => set("also")(e.target.value)}
                />
                <span className="form-hint" id="eyes-also-hint">
                  Separate them with commas.
                </span>
              </label>
              <div className="form-field">
                <span className="form-label">Countries</span>
                <CountryButton
                  className="btn btn-small country-pick"
                  title="Where are they known?"
                  label="Countries of the new person"
                  countries={draft.countries}
                  both
                  onPick={(countries) => setDraft((d) => ({ ...d, countries }))}
                />
              </div>
              {canGrade && (
                <div className="form-field">
                  <span className="form-label">Difficulty</span>
                  <Difficulty
                    of="the new person"
                    value={draft.difficulty}
                    onChange={(difficulty) => setDraft((d) => ({ ...d, difficulty }))}
                  />
                </div>
              )}
            </>
          )}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          {saved && (
            <p className="form-saved" role="status">
              {saved}
            </p>
          )}
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : forPerson ? "Add photo" : "Add person"}
            </button>
          </div>
        </form>
      </section>

      <section className="admin-panel eyes-people" aria-labelledby="eyes-list-title">
        <PanelHead
          id="eyes-list-title"
          title="People"
          subtitle={
            canAdd
              ? "Press a name to see their photos and add more."
              : "Press a name to see their photos."
          }
        >
          <CountryFilter
            value={country}
            countries={[...new Set(people.flatMap((p) => p.countries ?? []))]
              .filter((c) => c !== GENERAL)
              .sort()}
            onChange={setCountry}
          />
        </PanelHead>
        <div className="admin-tabs" role="group" aria-label="Show category">
          {topics.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={showing === t.id}
              aria-label={`${t.name} · ${listed.filter((p) => p.topic === t.id).length}`}
              onClick={() => setShowing(t.id)}
            >
              {t.name} <span>{listed.filter((p) => p.topic === t.id).length}</span>
            </button>
          ))}
        </div>
        {!canAdd && newCategory}
        {canRename && shown && (
          <CategoryName
            key={shown.id}
            open={`Rename ${shown.name}`}
            icon="pencil"
            label="Category’s name"
            initial={shown.name}
            action="Save"
            save={(name) => renameWhoseEyesCategory(shown.id, name)}
            onSaved={(renamed) =>
              setTopics((now) => now.map((t) => (t.id === renamed.id ? renamed : t)))
            }
          />
        )}
        {loadError && (
          <p className="error" role="alert">
            Couldn’t load the people. {loadError}
          </p>
        )}
        {inTopic.length === 0 && country && !loadError && (
          <p className="admin-empty">Nobody here for that country yet.</p>
        )}
        {inTopic.length === 0 && !country && !loadError && topics.length > 0 && (
          <EmptyCategory
            key={showing}
            category={shown}
            canDelete={canRemove}
            onGone={() => {
              setShowing(topics[0]!.id);
              setDraft((d) => (d.topic === showing ? { ...d, topic: topics[0]!.id } : d));
              void reload();
            }}
          />
        )}
        {canGrade && ungraded > 0 && (
          <p className="admin-note">
            {ungraded === 1
              ? "1 person here has no difficulty yet. They play as Medium until you pick one."
              : `${ungraded} people here have no difficulty yet. They play as Medium until you pick one.`}
          </p>
        )}
        <ul className="eyes-admin-list">
          {inTopic.map((p) => (
            <PersonLine
              key={p.id}
              person={p}
              chosen={p.id === forId}
              canAdd={canAdd}
              canGrade={canGrade}
              canPlace={canPlace}
              canRemove={canRemove}
              onPlaced={(countries) =>
                setPeople((now) => now.map((o) => (o.id === p.id ? { ...o, countries } : o)))
              }
              onGraded={(difficulty) =>
                setPeople((now) =>
                  now.map((o) =>
                    o.id === p.id ? { ...o, difficulty: difficulty ?? undefined } : o,
                  ),
                )
              }
              onChoose={() => addingTo(p.id)}
              onGone={() => {
                if (p.id === forId) addingTo(null);
                void reload();
              }}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Where a photo is picked: press it to choose a file, or drop one on it. */
function PhotoPicker({
  input,
  picked,
  onChoose,
}: {
  input: RefObject<HTMLInputElement | null>;
  picked: boolean;
  onChoose: (file: File | null) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      className="eyes-picker"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onChoose(e.dataTransfer.files[0] ?? null);
      }}
    >
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => onChoose(e.target.files?.[0] ?? null)}
      />
      <Icon name="upload" size={20} />
      <span>
        <strong>{picked ? "Choose another photo" : "Choose a photo"}</strong>
        {!picked && <span>A clear one of their face. You can also drop it here.</span>}
      </span>
    </label>
  );
}

/** A button that opens a category's name to fill in: for a new one, or to rename one. */
function CategoryName({
  open: openLabel,
  icon,
  label,
  initial = "",
  action,
  save,
  onSaved,
}: {
  /** What the button says. */
  open: string;
  icon: IconName;
  label: string;
  initial?: string;
  action: string;
  save: (name: string) => Promise<WhoseEyesCategory>;
  onSaved: (category: WhoseEyesCategory) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    setOpen(false);
    setName(initial);
    setProblem(null);
  };
  const submit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setProblem(null);
    try {
      const saved = await save(name.trim());
      setOpen(false);
      setName(initial && saved.name);
      onSaved(saved);
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return (
      <button type="button" className="btn btn-small eyes-new" onClick={() => setOpen(true)}>
        <Icon name={icon} size={16} />
        {openLabel}
      </button>
    );
  }
  // Not a form of its own: it sits inside the photo's.
  return (
    <div className="eyes-new-category">
      <label className="form-field">
        <span className="form-label">{label}</span>
        <input
          autoFocus
          value={name}
          maxLength={30}
          placeholder="Gospel Stars"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void submit();
          }}
        />
      </label>
      <span className="eyes-admin-actions">
        <button
          type="button"
          className="btn btn-small btn-primary"
          disabled={busy || !name.trim() || name.trim() === initial}
          onClick={() => void submit()}
        >
          {action}
        </button>
        <button type="button" className="btn btn-small" onClick={close}>
          Cancel
        </button>
      </span>
      {problem && (
        <p className="error small" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Said where the people would be; an added category nobody is in can be deleted. */
function EmptyCategory({
  category,
  canDelete,
  onGone,
}: {
  category: WhoseEyesCategory | undefined;
  canDelete: boolean;
  onGone: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    setProblem(null);
    try {
      await deleteWhoseEyesCategory(category!.id);
      onGone();
    } catch (cause) {
      setProblem(errorText(cause));
    }
  };
  return (
    <div className="eyes-empty">
      <p className="admin-empty">No one here yet. Hosts can pick it once it has a face.</p>
      {canDelete && category?.custom && (
        <button type="button" className="btn btn-small btn-danger" onClick={() => void remove()}>
          Delete category
        </button>
      )}
      {problem && (
        <p className="error small" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/**
 * A CSS background position (as a percentage) that shows the part of a picture starting at
 * `start` through a window `size` wide, of a picture `total` wide.
 */
const backgroundAt = (start: number, size: number, total: number) =>
  total > size ? `${(start / (total - size)) * 100}%` : "0%";

/** How much one wheel notch, pinch step or key press grows or shrinks a box. */
const RESIZE_STEP = 1.08;

/** How many teeth the size slider's zip has: a click for each one passed. */
const ZIP_TEETH = 60;

/** A finger's reach on screen, in pixels: the eyes box can be taken hold of this far around it. */
const REACH = 24;

/** How far a finger goes, in pixels, before a press outside the boxes brings the frame to it. */
const DRAG_START = 6;

/** The crop area is never taller than this share of the window; it keeps the photo's shape. */
const FRAME_MAX_VH = 45;

type Which = "eyes" | "photo";

/** Inline styles that place a box over the photo, in percent, with the photo showing in it. */
function boxStyle(box: Box, width: number, height: number, url: string, dim: number) {
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;
  const shade = `linear-gradient(rgb(10 4 30 / ${dim}), rgb(10 4 30 / ${dim}))`;
  return {
    left: percent(box.x, width),
    top: percent(box.y, height),
    width: percent(box.width, width),
    height: percent(box.height, height),
    // The same photo, lined up with the one under it, dimmed as much as asked.
    backgroundImage: `${shade}, url(${url})`,
    backgroundSize: `100% 100%, ${(width / box.width) * 100}% ${(height / box.height) * 100}%`,
    backgroundPosition: `0 0, ${backgroundAt(box.x, box.width, width)} ${backgroundAt(box.y, box.height, height)}`,
  };
}

/**
 * The picked photo with two boxes on it: the eyes (gold), placed by the face detector, and the
 * 4:5 photo shown after the round (dashed), framed around them. Drag on the eyes to move them,
 * anywhere else to move the photo frame. The slider beside it and a pinch anywhere resize the
 * eyes, with a zip's clicks; the frame resizes by its corner, and the wheel resizes whichever is
 * under it. The arrow keys and + and − move and resize the eyes, with Shift the photo frame. The
 * photo is never stretched: the area keeps its shape, as tall as fits.
 */
function Cropper({
  picked,
  onEyes,
  onPhoto,
}: {
  picked: Picked;
  onEyes: (eyes: Box) => void;
  onPhoto: (photo: Box) => void;
}) {
  const { image, eyes } = picked;
  const photo = photoOf(picked);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const frame = useRef<HTMLDivElement>(null);
  // What the pointer has hold of, and where in it.
  const drag = useRef<
    | { which: Which; dx: number; dy: number }
    | { which: "corner" }
    // Pressed outside both boxes: the frame comes once the pointer really moves.
    | { which: "waiting"; x: number; y: number }
    | null
  >(null);
  // Fingers on the photo, for a pinch: where each is, by pointer id.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ gap: number; width: number } | null>(null);

  const centreOf = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const inBox = (p: { x: number; y: number }, box: Box) =>
    p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
  /** A box of this kind, centred on a point, this wide: kept to its shape and the photo. */
  const place = (which: Which, cx: number, cy: number, w: number) =>
    which === "eyes"
      ? onEyes(eyesBoxAt(cx, cy, w, width, height))
      : onPhoto(photoBoxAt(cx, cy, w, width, height));
  const size = eyesSize(eyes.width, width, height);
  // The tooth the zip is at, kept here as well since several moves can come before a render.
  const tooth = useRef(Math.round(size * ZIP_TEETH));
  /** Resizes the eyes from their middle, clicking past the zip's teeth on the way. */
  const sizeEyes = (w: number) => {
    const c = centreOf(eyes);
    const box = eyesBoxAt(c.x, c.y, w, width, height);
    const to = eyesSize(box.width, width, height);
    const next = Math.round(to * ZIP_TEETH);
    zip(Math.abs(next - tooth.current), to);
    tooth.current = next;
    onEyes(box);
  };
  // Placed some other way, as by the face detector: the clicks carry on from there.
  useEffect(() => {
    tooth.current = Math.round(size * ZIP_TEETH);
  }, [size]);
  const resize = (which: Which, box: Box, by: number) => {
    if (which === "eyes") {
      sizeEyes(box.width * by);
      return;
    }
    const c = centreOf(box);
    place(which, c.x, c.y, box.width * by);
  };

  // The wheel resizes the box under the pointer rather than scrolling the page (React's wheel
  // events can't stop that).
  const latest = useRef({ eyes, photo, resize });
  useEffect(() => {
    latest.current = { eyes, photo, resize };
  });
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { eyes: e, photo: ph, resize: grow } = latest.current;
      const rect = el.getBoundingClientRect();
      const p = {
        x: ((event.clientX - rect.left) / rect.width) * width,
        y: ((event.clientY - rect.top) / rect.height) * height,
      };
      const over = inBox(p, e) ? "eyes" : "photo";
      grow(over, over === "eyes" ? e : ph, event.deltaY < 0 ? RESIZE_STEP : 1 / RESIZE_STEP);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [width, height]);

  /** Where a pointer is, in the photo's own pixels. */
  const at = (event: { clientX: number; clientY: number }) => {
    const rect = frame.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * width,
      y: ((event.clientY - rect.top) / rect.height) * height,
    };
  };
  /** How many of the photo's pixels one on screen is. */
  const scale = () => width / frame.current!.getBoundingClientRect().width;
  /** On the eyes, or near enough for a finger: a tiny box is still easy to take hold of. */
  const onTheEyes = (p: { x: number; y: number }) => {
    const c = centreOf(eyes);
    const reach = REACH * scale();
    return (
      Math.abs(p.x - c.x) <= Math.max(eyes.width / 2, reach) &&
      Math.abs(p.y - c.y) <= Math.max(eyes.height / 2, reach)
    );
  };
  const onTheCorner = (p: { x: number; y: number }) => {
    const reach = REACH * scale();
    return (
      Math.abs(p.x - photo.x - photo.width) <= reach &&
      Math.abs(p.y - photo.y - photo.height) <= reach
    );
  };
  const gapOf = () => {
    const [a, b] = [...fingers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, at(event));
    if (fingers.current.size === 2) {
      pinch.current = { gap: gapOf(), width: eyes.width };
      drag.current = null;
      return;
    }
    // The finger left over from a pinch doesn't start dragging.
    if (fingers.current.size > 2) return;
    const p = at(event);
    if (onTheEyes(p)) {
      const c = centreOf(eyes);
      drag.current = { which: "eyes", dx: c.x - p.x, dy: c.y - p.y };
      return;
    }
    if (onTheCorner(p)) {
      drag.current = { which: "corner" };
      return;
    }
    // Anywhere else takes the photo frame; outside it, the frame comes to the pointer.
    if (inBox(p, photo)) {
      const c = centreOf(photo);
      drag.current = { which: "photo", dx: c.x - p.x, dy: c.y - p.y };
    } else {
      drag.current = { which: "waiting", x: p.x, y: p.y };
    }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, at(event));
    if (pinch.current) {
      const gap = gapOf();
      if (pinch.current.gap > 0 && gap > 0) {
        sizeEyes((pinch.current.width * gap) / pinch.current.gap);
      }
      return;
    }
    if (!drag.current) return;
    const p = at(event);
    if (drag.current.which === "corner") {
      // From the middle, so the corner stays under the finger.
      const c = centreOf(photo);
      place("photo", c.x, c.y, Math.max((p.x - c.x) * 2, (p.y - c.y) * 2 * PHOTO_ASPECT));
      return;
    }
    if (drag.current.which === "waiting") {
      const moved = Math.hypot(p.x - drag.current.x, p.y - drag.current.y);
      if (moved < DRAG_START * scale()) return;
      drag.current = { which: "photo", dx: 0, dy: 0 };
    }
    const { which, dx, dy } = drag.current;
    place(which, p.x + dx, p.y + dy, (which === "eyes" ? eyes : photo).width);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
    if (fingers.current.size === 0) drag.current = null;
  };

  return (
    <div className="eyes-crop">
      <div
        ref={frame}
        className="eyes-crop-frame"
        data-eyes={picked.found}
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100% - 56px, calc(${FRAME_MAX_VH}vh * ${width / height}))`,
        }}
        role="application"
        tabIndex={0}
        aria-label="Eyes box and photo frame. Drag to move, scroll or pinch to resize. Arrow keys move the eyes and plus and minus resize them; hold Shift for the photo frame."
        aria-busy={picked.found === "looking"}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(event) => {
          const which: Which = event.shiftKey ? "photo" : "eyes";
          const box = which === "eyes" ? eyes : photo;
          const nudge = box.width * 0.04;
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-nudge, 0],
            ArrowRight: [nudge, 0],
            ArrowUp: [0, -nudge],
            ArrowDown: [0, nudge],
          };
          const step = moves[event.key];
          const c = centreOf(box);
          if (step) {
            place(which, c.x + step[0], c.y + step[1], box.width);
          } else if (event.key === "+" || event.key === "=") {
            resize(which, box, RESIZE_STEP);
          } else if (event.key === "-" || event.key === "_") {
            resize(which, box, 1 / RESIZE_STEP);
          } else {
            return;
          }
          event.preventDefault();
        }}
      >
        <img src={picked.url} alt="The photo being cropped" draggable={false} />
        <span
          className="eyes-crop-photo"
          aria-hidden="true"
          style={boxStyle(photo, width, height, picked.url, 0.3)}
        >
          <span className="eyes-crop-corner" />
        </span>
        <span
          className="eyes-crop-box"
          aria-hidden="true"
          style={boxStyle(eyes, width, height, picked.url, 0)}
        />
      </div>
      <ZipSlider
        label="Size of the eyes box"
        value={size}
        onChange={(to) => sizeEyes(eyesWidthAt(to, width, height))}
      />
    </div>
  );
}

type ResizeTarget =
  | { kind: "primary"; label: string; photoUrl: string }
  | { kind: "extra"; id: string; label: string; photoUrl: string };

/**
 * The person the form is adding photos to: every photo a game can pick for them, their own
 * first. Added photos can be clicked to resize them, or taken out one by one.
 */
function PersonPhotos({
  person,
  topics,
  canAdd,
  canMove,
  canName,
  canRemove,
  onChange,
  onMoved,
}: {
  person: AdminWhoseEyesPerson;
  topics: readonly WhoseEyesCategory[];
  canAdd: boolean;
  canMove: boolean;
  canName: boolean;
  canRemove: boolean;
  onChange: () => Promise<void> | void;
  /** They're in this category now. */
  onMoved: (topic: string) => Promise<void> | void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [resizing, setResizing] = useState<ResizeTarget | null>(null);
  const remove = async (id: string) => {
    setProblem(null);
    try {
      await deleteWhoseEyesPhoto(id);
      setConfirming(null);
      await onChange();
    } catch (cause) {
      setProblem(errorText(cause));
    }
  };
  return (
    <div className="eyes-person-photos">
      {canName && <OtherNames key={person.id} person={person} onSaved={onChange} />}
      {canMove && (
        <MoveCategory key={`move ${person.id}`} person={person} topics={topics} onMoved={onMoved} />
      )}
      <div>
        <h3>Photos</h3>
        <p className="admin-note">
          Each game shows one of them, picked at random.
          {canAdd && " Press a photo to resize it."}
        </p>
      </div>
      <ul className="eyes-photo-list" aria-label={`${person.name}’s photos`}>
        <li>
          {canAdd ? (
            <button
              type="button"
              className="eyes-photo-btn"
              aria-label={`Resize ${person.name}’s first photo`}
              onClick={() =>
                setResizing({ kind: "primary", label: "First photo", photoUrl: person.photo })
              }
            >
              <img src={person.eyes} alt="" width={160} height={48} />
            </button>
          ) : (
            <img src={person.eyes} alt="" width={160} height={48} />
          )}
          <span>First photo</span>
        </li>
        {person.photos.map((photo, i) => (
          <li key={photo.id}>
            {canAdd ? (
              <button
                type="button"
                className="eyes-photo-btn"
                aria-label={`Resize photo ${i + 2}`}
                onClick={() =>
                  setResizing({
                    kind: "extra",
                    id: photo.id,
                    label: `Photo ${i + 2}`,
                    photoUrl: photo.photo,
                  })
                }
              >
                <img src={photo.eyes} alt="" width={160} height={48} loading="lazy" />
              </button>
            ) : (
              <img src={photo.eyes} alt="" width={160} height={48} loading="lazy" />
            )}
            {confirming === photo.id ? (
              <span className="eyes-photo-actions">
                <button
                  type="button"
                  className="btn-link danger"
                  onClick={() => void remove(photo.id)}
                >
                  Remove
                </button>
                <button type="button" className="btn-link" onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </span>
            ) : (
              <span className="eyes-photo-actions">
                <span>Photo {i + 2}</span>
                {canRemove && (
                  <button
                    type="button"
                    className="btn-link"
                    aria-label={`Remove photo ${i + 2}`}
                    onClick={() => setConfirming(photo.id)}
                  >
                    Remove
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {resizing && (
        <PhotoResizeDialog
          key={resizing.photoUrl}
          person={person}
          target={resizing}
          onSaved={onChange}
          onClose={() => setResizing(null)}
        />
      )}
    </div>
  );
}

/** Pop-up to resize an already-added photo's eyes strip (and reveal frame) with the zip slider. */
function PhotoResizeDialog({
  person,
  target,
  onSaved,
  onClose,
}: {
  person: AdminWhoseEyesPerson;
  target: ResizeTarget;
  onSaved: () => Promise<void> | void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [photoMoved, setPhotoMoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let loaded: Picked;
      try {
        loaded = await loadImageUrl(target.photoUrl);
      } catch (cause) {
        if (!cancelled) setProblem(errorText(cause));
        return;
      }
      if (cancelled) return;
      setPicked(loaded);
      const eyes = await findEyes(loaded.image);
      if (cancelled) return;
      const { naturalWidth: w, naturalHeight: h } = loaded.image;
      setPicked((now) => {
        if (!now || now.url !== loaded.url) return now;
        if (!eyes) return { ...now, found: "guess" };
        return now.moved
          ? { ...now, found: "eyes" }
          : { ...now, found: "eyes", eyes: eyesBoxFromEyes(eyes[0], eyes[1], w, h) };
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [target.photoUrl]);

  const close = () => {
    if (!busy) onClose();
  };

  const save = async () => {
    if (!picked || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const eyesData = await cut(picked.image, picked.eyes, EYES_SIZE);
      const photoData = photoMoved
        ? await cut(picked.image, photoOf(picked), PHOTO_SIZE)
        : undefined;
      const payload = photoData ? { eyes: eyesData, photo: photoData } : { eyes: eyesData };
      if (target.kind === "primary") {
        await updateWhoseEyesPrimaryPhoto(person.id, payload);
      } else {
        await updateWhoseEyesExtraPhoto(target.id, payload);
      }
      await onSaved();
      onClose();
    } catch (cause) {
      setProblem(errorText(cause));
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="app-dialog eyes-crop-dialog"
      aria-labelledby="eyes-resize-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="eyes-crop-dialog-body">
        <header className="eyes-crop-dialog-head">
          <div>
            <h2 id="eyes-resize-title">Resize photo</h2>
            <p>
              {person.name} · {target.label}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-small"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={16} />
          </button>
        </header>
        {picked ? (
          <>
            <Cropper
              picked={picked}
              onEyes={(eyes) => setPicked((now) => now && { ...now, eyes, moved: true })}
              onPhoto={(photo) => {
                setPhotoMoved(true);
                setPicked((now) => now && { ...now, photo });
              }}
            />
            <p className="admin-note">
              Drag the gold box to move it. Pull the slider up for smaller or down for bigger, or
              pinch the photo. Drag the dashed corner to crop the reveal photo too.
            </p>
          </>
        ) : (
          !problem && <p className="admin-note">Loading photo…</p>
        )}
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="eyes-crop-dialog-actions">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !picked}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/**
 * The display name and other names that count for a person: editable for an upload (saved with
 * Save), shown as they are for the starter set, whose names ship with the site.
 */
function OtherNames({
  person,
  onSaved,
}: {
  person: AdminWhoseEyesPerson;
  onSaved: () => Promise<void> | void;
}) {
  const current = person.answers.slice(1).join(", ");
  const [name, setName] = useState(person.name);
  const [text, setText] = useState(current);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  if (person.starter) {
    return <p className="admin-note">Also accepted: {current || "no other names"}.</p>;
  }
  const unchanged = name.trim() === person.name && text.trim() === current;
  const save = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || busy || unchanged) return;
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const also = text
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await updateWhoseEyesNames(person.id, { name: trimmedName, also });
      setName(updated.name);
      setText(updated.answers.slice(1).join(", "));
      setSaved(true);
      await onSaved();
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="eyes-names-edit">
      <label className="form-field">
        <span className="form-label">Name</span>
        <input
          value={name}
          maxLength={60}
          required
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void save();
          }}
        />
      </label>
      <label className="form-field">
        <span className="form-label">Other names that count</span>
        <span className="eyes-names-row">
          <input
            value={text}
            placeholder="Separate with commas"
            onChange={(e) => {
              setText(e.target.value);
              setSaved(false);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void save();
            }}
          />
          <button
            type="button"
            className="btn"
            disabled={busy || !name.trim() || unchanged}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </span>
      </label>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {saved && (
        <p className="form-saved" role="status">
          Names saved.
        </p>
      )}
    </div>
  );
}

/** The category someone is in, and moving them to another. */
function MoveCategory({
  person,
  topics,
  onMoved,
}: {
  person: AdminWhoseEyesPerson;
  topics: readonly WhoseEyesCategory[];
  onMoved: (topic: string) => Promise<void> | void;
}) {
  const [topic, setTopic] = useState(person.topic);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const move = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await moveWhoseEyesPerson(person.id, topic);
      setMoved(topics.find((t) => t.id === topic)?.name ?? null);
      await onMoved(topic);
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="eyes-names-edit">
      <label className="form-field">
        <span className="form-label">Category</span>
        <span className="eyes-names-row">
          <select
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setProblem(null);
              setMoved(null);
            }}
          >
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            disabled={busy || topic === person.topic}
            onClick={() => void move()}
          >
            {busy ? "Moving…" : "Move"}
          </button>
        </span>
      </label>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {moved && (
        <p className="form-saved" role="status">
          Moved to {moved}, with all their photos.
        </p>
      )}
    </div>
  );
}

function PersonLine({
  person,
  chosen,
  canAdd,
  canGrade,
  canPlace,
  canRemove,
  onPlaced,
  onGraded,
  onChoose,
  onGone,
}: {
  person: AdminWhoseEyesPerson;
  /** The form is adding photos to them. */
  chosen: boolean;
  canAdd: boolean;
  canGrade: boolean;
  canPlace: boolean;
  canRemove: boolean;
  onPlaced: (countries: string[]) => void;
  onGraded: (difficulty: WhoseEyesDifficulty | null) => void;
  /** Opens them, to add photos or see the ones they have. */
  onChoose: () => void;
  onGone: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await deleteWhoseEyesPerson(person.id);
      onGone();
    } catch (cause) {
      setProblem(errorText(cause));
      setBusy(false);
    }
  };
  const grade = async (difficulty: WhoseEyesDifficulty | null) => {
    const before = person.difficulty ?? null;
    setProblem(null);
    // Shown at once, and put back if it couldn't be saved.
    onGraded(difficulty);
    try {
      await setWhoseEyesDifficulty(person.id, difficulty);
    } catch (cause) {
      onGraded(before);
      setProblem(errorText(cause));
    }
  };
  const place = async (countries: string[]) => {
    const before = person.countries ?? [];
    setProblem(null);
    onPlaced(countries);
    try {
      await setWhoseEyesCountries(person.id, countries);
    } catch (cause) {
      onPlaced(before);
      setProblem(errorText(cause));
    }
  };
  return (
    <li className={`eyes-admin-row${chosen ? " chosen" : ""}`}>
      <img src={person.eyes} alt="" loading="lazy" width={160} height={48} />
      <span className="name-text">
        <button
          type="button"
          className="eyes-person-name"
          aria-label={canAdd ? `Add photos of ${person.name}` : `See photos of ${person.name}`}
          aria-pressed={chosen}
          onClick={onChoose}
        >
          <strong>{person.name}</strong>
        </button>
        <span>{person.answers.slice(1).join(", ") || "No other names"}</span>
        {problem && (
          <span className="error" role="alert">
            {problem}
          </span>
        )}
      </span>
      <span className="eyes-photo-count">
        {person.photos.length + 1} {person.photos.length === 0 ? "photo" : "photos"}
      </span>
      {person.starter ? (
        <span className="status-pill" title="Comes with the site, so it can’t be removed">
          Starter
        </span>
      ) : !canRemove ? null : confirming ? (
        <span className="eyes-admin-actions">
          <button
            className="btn btn-small btn-danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            Remove
          </button>
          <button className="btn btn-small" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button
          className="btn btn-small"
          aria-label={`Remove ${person.name}`}
          onClick={() => setConfirming(true)}
        >
          Remove
        </button>
      )}
      <CountryButton
        className="country-pick eyes-country"
        title={`Where is ${person.name} known?`}
        label={`Countries of ${person.name}`}
        countries={person.countries ?? []}
        both
        disabled={!canPlace}
        onPick={(countries) => void place(countries)}
      />
      {canGrade && (
        <Difficulty
          of={person.name}
          value={person.difficulty ?? null}
          onChange={(difficulty) => void grade(difficulty)}
        />
      )}
    </li>
  );
}

/** Easy to Insane, one at most; pressing the one that's on takes it off again. */
function Difficulty({
  of,
  value,
  onChange,
}: {
  /** Whose it is, for screen readers. */
  of: string;
  value: WhoseEyesDifficulty | null;
  onChange: (difficulty: WhoseEyesDifficulty | null) => void;
}) {
  return (
    <div className="eyes-difficulty" role="group" aria-label={`Difficulty of ${of}`}>
      {WHOSE_EYES_DIFFICULTIES.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={value === d}
          onClick={() => onChange(value === d ? null : d)}
        >
          {whoseEyesDifficultyName(d)}
        </button>
      ))}
    </div>
  );
}

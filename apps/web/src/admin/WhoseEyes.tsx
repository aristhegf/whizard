import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import {
  addWhoseEyesPerson,
  deleteWhoseEyesPerson,
  fetchAdminWhoseEyes,
  type AdminWhoseEyesPerson,
} from "../api";
import { formatNumber } from "../format";
import { errorText } from "../ui/common";
import { Icon } from "../ui/Icon";
import {
  EYES_SIZE,
  PHOTO_SIZE,
  eyesBoxAt,
  eyesBoxFromEyes,
  initialEyesBox,
  photoBoxFor,
  type Box,
} from "./eyesCrop";
import { findEyes } from "./faceDetect";
import { PanelHead } from "./parts";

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
}

interface Draft {
  topic: string;
  name: string;
  also: string;
}

const emptyDraft = (topic: string): Draft => ({ topic, name: "", also: "" });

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
      });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn’t a picture this browser can open."));
    };
    image.src = url;
  });
}

/** `/admin/whose-eyes`: the famous people in Whose Eyes?, and adding more with a photo. */
export function WhoseEyes() {
  const [topics, setTopics] = useState<{ id: string; name: string }[]>([]);
  const [people, setPeople] = useState<AdminWhoseEyesPerson[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft("nigerian-music"));
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [showing, setShowing] = useState("nigerian-music");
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
      const photoBox = photoBoxFor(eyes, image.naturalWidth, image.naturalHeight);
      const [eyesData, photoData] = await Promise.all([
        cut(image, eyes, EYES_SIZE),
        cut(image, photoBox, PHOTO_SIZE),
      ]);
      const person = await addWhoseEyesPerson({
        topic: draft.topic,
        name: draft.name.trim(),
        also: draft.also
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        eyes: eyesData,
        photo: photoData,
      });
      setSaved(`${person.name} added. They’re in new games straight away.`);
      setDraft(emptyDraft(draft.topic));
      setPicked(null);
      setShowing(draft.topic);
      if (file.current) file.current.value = "";
      void reload();
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const inTopic = people.filter((p) => p.topic === showing);

  return (
    <div className="admin-grid">
      <section className="panel admin-panel span-6" aria-labelledby="eyes-form-title">
        <PanelHead
          id="eyes-form-title"
          icon="plus"
          title="Add A Famous Person"
          subtitle="Pick a clear photo of their face: the box finds the eyes. Drag it if it's off."
        />
        <form className="question-form" onSubmit={(e) => void submit(e)}>
          <label className="form-field">
            <span className="form-label">Topic</span>
            <select value={draft.topic} onChange={(e) => set("topic")(e.target.value)}>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span className="form-label">Photo</span>
            <input
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void choose(e.target.files?.[0] ?? null)}
            />
          </label>
          {picked && (
            <Cropper
              picked={picked}
              onChange={(eyes) => setPicked({ ...picked, eyes, moved: true })}
            />
          )}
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
              value={draft.also}
              placeholder="Burna, Damini Ogulu, Odogwu"
              onChange={(e) => set("also")(e.target.value)}
            />
          </label>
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
              {busy ? "Saving…" : "Add person"}
            </button>
          </div>
        </form>
      </section>

      <section className="panel admin-panel span-6" aria-labelledby="eyes-list-title">
        <PanelHead
          id="eyes-list-title"
          icon="eye"
          title="Whose Eyes? People"
          subtitle={`${formatNumber(inTopic.length)} in this topic. The starter set ships with the site and can’t be removed here.`}
        />
        <div className="chips eyes-admin-tabs" role="group" aria-label="Show topic">
          {topics.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={showing === t.id}
              className="chip"
              onClick={() => setShowing(t.id)}
            >
              {t.name} · {people.filter((p) => p.topic === t.id).length}
            </button>
          ))}
        </div>
        {loadError && (
          <p className="error" role="alert">
            Couldn’t load the people. {loadError}
          </p>
        )}
        <ul className="eyes-admin-list">
          {inTopic.map((p) => (
            <PersonLine key={p.id} person={p} onGone={() => void reload()} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * A CSS background position (as a percentage) that shows the part of a picture starting at
 * `start` through a window `size` wide, of a picture `total` wide.
 */
const backgroundAt = (start: number, size: number, total: number) =>
  total > size ? `${(start / (total - size)) * 100}%` : "0%";

/** How much one wheel notch, pinch step or key press grows or shrinks the box. */
const RESIZE_STEP = 1.08;

/**
 * The picked photo with the eyes box on it, placed by the face detector: drag it to move it,
 * scroll or pinch to resize it. The arrow keys move it and + and − resize it, for a keyboard.
 * The box is exactly what players see; the reveal photo is framed around it.
 */
function Cropper({ picked, onChange }: { picked: Picked; onChange: (eyes: Box) => void }) {
  const { image, eyes } = picked;
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  // Fingers on the photo, for a pinch: where each is, by pointer id.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ gap: number; width: number } | null>(null);
  const centre = { x: eyes.x + eyes.width / 2, y: eyes.y + eyes.height / 2 };
  const resize = (by: number) =>
    onChange(eyesBoxAt(centre.x, centre.y, eyes.width * by, width, height));

  // The wheel resizes the box rather than scrolling the page (React's wheel events can't stop that).
  const latest = useRef({ eyes, onChange });
  useEffect(() => {
    latest.current = { eyes, onChange };
  });
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { eyes: box, onChange: change } = latest.current;
      const by = event.deltaY < 0 ? RESIZE_STEP : 1 / RESIZE_STEP;
      change(
        eyesBoxAt(box.x + box.width / 2, box.y + box.height / 2, box.width * by, width, height),
      );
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
  const gapOf = () => {
    const [a, b] = [...fingers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, at(event));
    if (fingers.current.size === 2) {
      drag.current = null;
      pinch.current = { gap: gapOf(), width: eyes.width };
      return;
    }
    const p = at(event);
    const inside =
      p.x >= eyes.x && p.x <= eyes.x + eyes.width && p.y >= eyes.y && p.y <= eyes.y + eyes.height;
    // A press outside the box brings it there.
    if (!inside) onChange(eyesBoxAt(p.x, p.y, eyes.width, width, height));
    drag.current = inside ? { dx: centre.x - p.x, dy: centre.y - p.y } : { dx: 0, dy: 0 };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, at(event));
    if (pinch.current) {
      const gap = gapOf();
      if (pinch.current.gap > 0 && gap > 0) {
        onChange(
          eyesBoxAt(
            centre.x,
            centre.y,
            (pinch.current.width * gap) / pinch.current.gap,
            width,
            height,
          ),
        );
      }
      return;
    }
    if (!drag.current) return;
    const p = at(event);
    onChange(eyesBoxAt(p.x + drag.current.dx, p.y + drag.current.dy, eyes.width, width, height));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
    if (fingers.current.size === 0) drag.current = null;
  };

  const nudge = eyes.width * 0.04;
  return (
    <div
      ref={frame}
      className="eyes-crop-frame"
      data-eyes={picked.found}
      style={{ aspectRatio: `${width} / ${height}` }}
      role="application"
      tabIndex={0}
      aria-label="Eyes box. Drag to move, scroll or pinch to resize. Arrow keys move it, plus and minus resize it."
      aria-busy={picked.found === "looking"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(event) => {
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-nudge, 0],
          ArrowRight: [nudge, 0],
          ArrowUp: [0, -nudge],
          ArrowDown: [0, nudge],
        };
        const step = moves[event.key];
        if (step) {
          onChange(eyesBoxAt(centre.x + step[0], centre.y + step[1], eyes.width, width, height));
        } else if (event.key === "+" || event.key === "=") {
          resize(RESIZE_STEP);
        } else if (event.key === "-" || event.key === "_") {
          resize(1 / RESIZE_STEP);
        } else {
          return;
        }
        event.preventDefault();
      }}
    >
      <img src={picked.url} alt="The photo being cropped" draggable={false} />
      <span
        className="eyes-crop-box"
        aria-hidden="true"
        style={{
          left: percent(eyes.x, width),
          top: percent(eyes.y, height),
          width: percent(eyes.width, width),
          height: percent(eyes.height, height),
          // The same photo, undimmed, lined up with the one under it.
          backgroundImage: `url(${picked.url})`,
          backgroundSize: `${(width / eyes.width) * 100}% ${(height / eyes.height) * 100}%`,
          backgroundPosition: `${backgroundAt(eyes.x, eyes.width, width)} ${backgroundAt(eyes.y, eyes.height, height)}`,
        }}
      />
    </div>
  );
}

function PersonLine({ person, onGone }: { person: AdminWhoseEyesPerson; onGone: () => void }) {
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
  return (
    <li className="eyes-admin-row">
      <img src={person.eyes} alt="" loading="lazy" width={160} height={48} />
      <span className="name-text">
        <strong>{person.name}</strong>
        <span>{person.answers.slice(1).join(", ") || "No other names"}</span>
        {person.credit.author && (
          <span className="muted small">
            {person.credit.author} · {person.credit.license}
          </span>
        )}
        {problem && (
          <span className="error" role="alert">
            {problem}
          </span>
        )}
      </span>
      {person.starter ? (
        <span className="status-pill">Starter</span>
      ) : confirming ? (
        <span className="eyes-admin-actions">
          <button className="btn btn-danger" disabled={busy} onClick={() => void remove()}>
            Remove
          </button>
          <button className="btn" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button
          className="btn icon-btn"
          aria-label={`Remove ${person.name}`}
          onClick={() => setConfirming(true)}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </li>
  );
}

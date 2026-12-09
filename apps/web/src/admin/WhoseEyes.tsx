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
  initialEyesBox,
  photoBoxFor,
  type Box,
} from "./eyesCrop";
import { PanelHead } from "./parts";

/** A photo the admin picked, decoded, with where the eyes are in its own pixels. */
interface Picked {
  url: string;
  image: HTMLImageElement;
  eyes: Box;
}

interface Draft {
  topic: string;
  name: string;
  also: string;
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}

const emptyDraft = (topic: string): Draft => ({
  topic,
  name: "",
  also: "",
  author: "",
  license: "",
  licenseUrl: "",
  source: "",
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
      resolve({ url, image, eyes: initialEyesBox(image.naturalWidth, image.naturalHeight) });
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
    try {
      setPicked(await loadImage(chosen));
    } catch (cause) {
      setProblem(errorText(cause));
    }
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
        author: draft.author.trim(),
        license: draft.license.trim(),
        licenseUrl: draft.licenseUrl.trim(),
        source: draft.source.trim(),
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
          subtitle="Only use photos you’re allowed to: your own, or freely licensed ones you credit."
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
            <span className="form-hint">
              A clear photo of their face, looking at the camera, eyes open.
            </span>
          </label>
          {picked && (
            <Cropper picked={picked} onChange={(eyes) => setPicked({ ...picked, eyes })} />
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
            <span className="form-hint">
              Separate with commas. Small typos are let through anyway.
            </span>
          </label>
          <div className="form-row two">
            <label className="form-field">
              <span className="form-label">Photo by</span>
              <input
                value={draft.author}
                maxLength={200}
                required
                onChange={(e) => set("author")(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span className="form-label">Licence</span>
              <input
                value={draft.license}
                maxLength={60}
                required
                placeholder="CC BY-SA 4.0"
                onChange={(e) => set("license")(e.target.value)}
              />
            </label>
          </div>
          <label className="form-field">
            <span className="form-label">Where the photo is from (link)</span>
            <input
              type="url"
              value={draft.source}
              onChange={(e) => set("source")(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span className="form-label">Licence link</span>
            <input
              type="url"
              value={draft.licenseUrl}
              onChange={(e) => set("licenseUrl")(e.target.value)}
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
 * The picked photo with the eyes box over it: drag the box onto the eyes, and size it with the
 * slider. The previews show exactly what players will see.
 */
function Cropper({ picked, onChange }: { picked: Picked; onChange: (eyes: Box) => void }) {
  const { image, eyes } = picked;
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const eyesPreview = useRef<HTMLCanvasElement>(null);
  const photoPreview = useRef<HTMLCanvasElement>(null);
  const photo = photoBoxFor(eyes, width, height);

  useEffect(() => {
    const paint = (canvas: HTMLCanvasElement | null, box: Box) => {
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      context.drawImage(
        image,
        box.x,
        box.y,
        box.width,
        box.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    };
    paint(eyesPreview.current, eyes);
    paint(photoPreview.current, photo);
  }, [image, eyes, photo]);

  /** Where a pointer is, in the photo's own pixels. */
  const at = (event: PointerEvent) => {
    const rect = frame.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * width,
      y: ((event.clientY - rect.top) / rect.height) * height,
    };
  };
  const centre = { x: eyes.x + eyes.width / 2, y: eyes.y + eyes.height / 2 };
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;

  return (
    <div className="eyes-cropper">
      <div
        ref={frame}
        className="eyes-crop-frame"
        style={{ aspectRatio: `${width} / ${height}` }}
        onPointerDown={(event) => {
          const p = at(event);
          drag.current = { dx: centre.x - p.x, dy: centre.y - p.y };
          // A press outside the box jumps it there.
          if (
            p.x < eyes.x ||
            p.x > eyes.x + eyes.width ||
            p.y < eyes.y ||
            p.y > eyes.y + eyes.height
          ) {
            drag.current = { dx: 0, dy: 0 };
            onChange(eyesBoxAt(p.x, p.y, eyes.width, width, height));
          }
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const p = at(event);
          onChange(
            eyesBoxAt(p.x + drag.current.dx, p.y + drag.current.dy, eyes.width, width, height),
          );
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <img src={picked.url} alt="The photo being cropped" draggable={false} />
        <span
          className="eyes-crop-photo"
          aria-hidden="true"
          style={{
            left: percent(photo.x, width),
            top: percent(photo.y, height),
            width: percent(photo.width, width),
            height: percent(photo.height, height),
          }}
        />
        <span
          className="eyes-crop-box"
          aria-hidden="true"
          style={{
            left: percent(eyes.x, width),
            top: percent(eyes.y, height),
            width: percent(eyes.width, width),
            height: percent(eyes.height, height),
          }}
        />
      </div>
      <label className="form-field">
        <span className="form-label">Eyes box size</span>
        <input
          type="range"
          min={Math.min(120, width)}
          max={Math.min(width, height * (10 / 3))}
          value={Math.round(eyes.width)}
          onChange={(e) =>
            onChange(eyesBoxAt(centre.x, centre.y, Number(e.target.value), width, height))
          }
        />
        <span className="form-hint">
          Drag the yellow box onto the eyes, brows included, nose left out. The dashed frame is the
          photo shown at the reveal.
        </span>
      </label>
      <div className="eyes-crop-previews">
        <figure>
          <canvas ref={eyesPreview} width={EYES_SIZE.width / 2} height={EYES_SIZE.height / 2} />
          <figcaption>What players guess from</figcaption>
        </figure>
        <figure>
          <canvas ref={photoPreview} width={PHOTO_SIZE.width / 4} height={PHOTO_SIZE.height / 4} />
          <figcaption>The reveal</figcaption>
        </figure>
      </div>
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
        <span className="muted small">
          {person.credit.author} · {person.credit.license}
        </span>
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

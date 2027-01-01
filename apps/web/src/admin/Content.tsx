import {
  QUESTION_FILTERS,
  QUESTION_SORTS,
  type AdminQuestionDetail,
  type AdminQuestionList,
  type QuestionFilter,
  type QuestionImportResult,
  type QuestionInput,
  type QuestionSort,
  type ReportAction,
} from "@whizard/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  addQuestion,
  decideReport,
  fetchAdminQuestion,
  fetchAdminQuestions,
  importQuestions,
  revertQuestion,
  saveQuestion,
} from "../api";
import { formatNumber, formatPercent } from "../format";
import { linkTo, navigate } from "../router";
import { useTopics } from "../topics";
import { Icon } from "../ui/Icon";
import { CountryButton, countriesLabel } from "../ui/CountryPicker";
import { CountryFilter, PanelHead, StatBox } from "./parts";
import {
  answersOf,
  editPath,
  LEVEL_NAMES,
  LEVELS,
  ORIGIN,
  PLAY,
  rightShare,
  topicArt,
  topicName,
} from "./questionParts";

// The same limits the bank's own checks use.
const PROMPT_MAX = 120;
const CHOICE_MAX = 40;
const EXPLANATION_MAX = 160;

const FILTER_LABELS: Record<QuestionFilter, string> = {
  all: "All",
  added: "Added",
  edited: "Edited",
  out: "Out of play",
};

const SORT_LABELS: Record<QuestionSort, string> = {
  id: "By ID",
  hardest: "Hardest first",
  played: "Most played",
};

/** `/admin/content`, and `/admin/content/:id` or `/admin/content/new` for the editor. */
export function Content({ item, admin }: { item: string | null; admin: boolean }) {
  return item ? (
    <Editor key={item} id={item === "new" ? null : item} canDelete={admin} />
  ) : (
    <Browser canDelete={admin} />
  );
}

// Browsing --------------------------------------------------------------------------------------

function Browser({ canDelete }: { canDelete: boolean }) {
  const initial = new URLSearchParams(location.search);
  const { topics: catalogue } = useTopics("admin");
  /** A row's topic: the admin catalogue first — it knows uploaded art and off topics. */
  const nameOf = (id: string) => catalogue.find((c) => c.id === id)?.name ?? topicName(id);
  const artOf = (id: string) => catalogue.find((c) => c.id === id)?.art ?? topicArt(id);
  const [category, setCategory] = useState(initial.get("category") ?? "");
  const [difficulty, setDifficulty] = useState(initial.get("difficulty") ?? "");
  const [country, setCountry] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<QuestionFilter>("all");
  const [sort, setSort] = useState<QuestionSort>("id");
  const [pages, setPages] = useState(1);
  const [data, setData] = useState<AdminQuestionList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{ name: string; result: QuestionImportResult } | null>(
    null,
  );
  const [importProblem, setImportProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteNote, setDeleteNote] = useState<string | null>(null);
  const [deleteProblem, setDeleteProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim().toLowerCase()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        let all: AdminQuestionList | null = null;
        for (let page = 0; page < pages && (!all || all.more); page++) {
          const next = await fetchAdminQuestions({
            category,
            difficulty,
            country,
            q: search,
            filter,
            sort,
            offset: all?.questions.length ?? 0,
          });
          all = all ? { ...next, questions: [...all.questions, ...next.questions] } : next;
        }
        if (live) {
          setData(all);
          setError(null);
        }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [category, difficulty, country, search, filter, sort, pages, reload]);

  /** Reads a JSON or CSV file of questions and sends it to be checked and added, row by row. */
  const importFile = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setImportProblem(null);
    setImported(null);
    try {
      const result = await importQuestions(file.name, await file.text());
      setImported({ name: file.name, result });
      if (result.added > 0) setReload((n) => n + 1);
    } catch (e) {
      setImportProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPages(1);
      setPicked(new Set());
      setConfirmDelete(false);
      setDeleteNote(null);
      setDeleteProblem(null);
    };

  /** Only admin-added questions can go; shipped ones are permanent and only ever revert. */
  const selectableIds = (data?.questions ?? [])
    .filter((q) => canDelete && q.origin === "added")
    .map((q) => q.id);

  const togglePick = (id: string) => {
    setDeleteNote(null);
    setDeleteProblem(null);
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** Deletes every picked question, one request each, and reports honestly if some failed. */
  const bulkDelete = async () => {
    const ids = [...picked];
    setDeleting(true);
    setConfirmDelete(false);
    setDeleteNote(null);
    setDeleteProblem(null);
    let done = 0;
    let lastError: string | null = null;
    for (const id of ids) {
      try {
        await revertQuestion(id);
        done += 1;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    setDeleting(false);
    setPicked(new Set());
    setReload((n) => n + 1);
    if (done === ids.length) {
      setDeleteNote(`Deleted ${done} ${done === 1 ? "question" : "questions"}.`);
    } else if (done > 0) {
      setDeleteNote(`Deleted ${done} of ${ids.length}. ${lastError ?? ""}`.trim());
    } else {
      setDeleteProblem(lastError ?? "Couldn’t delete the selected questions.");
    }
  };

  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      <section className="admin-panel span-12" aria-labelledby="content-title">
        <PanelHead
          id="content-title"
          title="Question bank"
          subtitle={data ? `${formatNumber(data.total)} questions` : "Loading…"}
        >
          <span className="admin-head-actions">
            <input
              ref={fileInput}
              className="sr-only"
              type="file"
              accept=".json,.csv,application/json,text/csv"
              aria-label="Import a question file"
              onChange={(e) => void importFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              className="btn btn-small"
              disabled={importing}
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="upload" size={18} />
              {importing ? "Importing…" : "Import file"}
            </button>
            <a className="btn btn-small btn-primary" {...linkTo("/admin/content/new")}>
              <Icon name="plus" size={18} />
              Add a question
            </a>
          </span>
        </PanelHead>

        {importProblem && (
          <p className="error" role="alert">
            Couldn’t import that file. {importProblem}
          </p>
        )}
        {imported && (
          <div className="import-report" role="status">
            <p className={imported.result.added > 0 ? "ok-text" : undefined}>
              {imported.result.added > 0
                ? `Imported ${formatNumber(imported.result.added)} ${
                    imported.result.added === 1 ? "question" : "questions"
                  } from ${imported.name}.`
                : `Nothing new was imported from ${imported.name}.`}
            </p>
            {(imported.result.errors.length > 0 || imported.result.skipped.length > 0) && (
              <ul>
                {imported.result.errors.map((note) => (
                  <li key={`error-${note.row}`} className="error">
                    Row {note.row}: {note.message}
                  </li>
                ))}
                {imported.result.skipped.map((note) => (
                  <li key={`skipped-${note.row}`}>
                    Row {note.row}: {note.message}
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn-small" onClick={() => setImported(null)}>
              Dismiss
            </button>
          </div>
        )}

        <div className="content-tools">
          <label className="admin-search">
            <span className="sr-only">Search questions</span>
            <input
              type="search"
              placeholder="Search questions, answers or IDs"
              value={query}
              onChange={(e) => reset(setQuery)(e.target.value)}
            />
          </label>
          <label>
            <span className="sr-only">Topic</span>
            <select value={category} onChange={(e) => reset(setCategory)(e.target.value)}>
              <option value="">All topics</option>
              {catalogue.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Level</span>
            <select value={difficulty} onChange={(e) => reset(setDifficulty)(e.target.value)}>
              <option value="">All levels</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {LEVEL_NAMES[l]}
                </option>
              ))}
            </select>
          </label>
          <CountryFilter
            value={country}
            countries={data?.countries ?? []}
            onChange={reset(setCountry)}
          />
          <label>
            <span className="sr-only">Order</span>
            <select value={sort} onChange={(e) => reset(setSort)(e.target.value as QuestionSort)}>
              {QUESTION_SORTS.map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-switch content-filter" role="group" aria-label="Show">
          {QUESTION_FILTERS.map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => reset(setFilter)(f)}>
              {FILTER_LABELS[f]}
            </button>
          ))}
        </div>

        {selectableIds.length > 0 && (
          <div className="content-bulk" role="group" aria-label="Bulk delete">
            <label className="content-check">
              <input
                type="checkbox"
                checked={
                  picked.size > 0 &&
                  picked.size === selectableIds.length &&
                  selectableIds.every((id) => picked.has(id))
                }
                disabled={deleting}
                aria-label="Select all added questions shown"
                onChange={() =>
                  setPicked(
                    picked.size > 0 &&
                      picked.size === selectableIds.length &&
                      selectableIds.every((id) => picked.has(id))
                      ? new Set()
                      : new Set(selectableIds),
                  )
                }
              />
            </label>
            <span>{picked.size > 0 ? `${picked.size} selected` : "Select all added"}</span>
            {picked.size > 0 &&
              (confirmDelete ? (
                <>
                  <button
                    className="btn btn-small btn-danger"
                    disabled={deleting}
                    onClick={() => void bulkDelete()}
                  >
                    {deleting ? "Deleting…" : `Yes, delete ${picked.size}`}
                  </button>
                  <button
                    className="btn btn-small"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="btn btn-small btn-danger"
                    onClick={() => {
                      setConfirmDelete(true);
                      setDeleteNote(null);
                      setDeleteProblem(null);
                    }}
                  >
                    Delete selected
                  </button>
                  <button className="btn btn-small" onClick={() => setPicked(new Set())}>
                    Clear
                  </button>
                </>
              ))}
          </div>
        )}
        {deleteNote && (
          <p className="form-saved" role="status">
            {deleteNote}
          </p>
        )}
        {deleteProblem && (
          <p className="error" role="alert">
            {deleteProblem}
          </p>
        )}

        {error && !data && (
          <p className="error" role="alert">
            Couldn’t load the questions. {error}
          </p>
        )}
        {data && data.questions.length === 0 && <p className="admin-empty">No questions match.</p>}
        <ul className="content-list">
          {(data?.questions ?? []).map((q) => {
            const share = rightShare(q);
            const art = artOf(q.category);
            const row = (
              <a className="content-row" {...linkTo(editPath(q.id))}>
                <span className="rank-art">{art && <img src={art} alt="" loading="lazy" />}</span>
                <span className="content-text">
                  <strong>{q.prompt}</strong>
                  <span className="report-answer">✓ {q.choices[0]}</span>
                  <span className="content-meta">
                    {q.id} · {nameOf(q.category)} · {LEVEL_NAMES[q.difficulty]} · {q.topic} ·{" "}
                    {countriesLabel(q.countries)}
                  </span>
                </span>
                <span className="content-share">
                  {share === null ? "–" : formatPercent(share)}
                  <span>{formatNumber(answersOf(q))} answers</span>
                </span>
                <span className="content-status">
                  {ORIGIN[q.origin] && (
                    <span className="status-pill status-admin">{ORIGIN[q.origin]}</span>
                  )}
                  <span className={`status-pill ${PLAY[q.play].tone}`}>{PLAY[q.play].label}</span>
                </span>
              </a>
            );
            return (
              <li key={q.id}>
                {q.origin === "added" ? (
                  <div className="content-item">
                    <label className="content-check">
                      <input
                        type="checkbox"
                        checked={picked.has(q.id)}
                        disabled={deleting}
                        aria-label={`Select ${q.prompt}`}
                        onChange={() => togglePick(q.id)}
                      />
                    </label>
                    {row}
                  </div>
                ) : (
                  row
                )}
              </li>
            );
          })}
        </ul>
        {data?.more && (
          <button className="btn admin-load-more" onClick={() => setPages((p) => p + 1)}>
            Show more
          </button>
        )}
      </section>
    </div>
  );
}

// Editing ---------------------------------------------------------------------------------------

const EMPTY: QuestionInput = {
  topic: "",
  difficulty: "easy",
  prompt: "",
  choices: ["", "", "", ""],
  explanation: "",
  reference: null,
  countries: [],
};

/** Categories whose questions must say where the answer can be checked. */
const REQUIRED_REFERENCE: Record<string, { label: string; hint: string }> = {
  bible: { label: "Verse reference", hint: "Required for Bible questions, e.g. John 3:16" },
  quran: {
    label: "Reference (surah and ayah)",
    hint: "Required for Quran questions, e.g. Al-Baqarah 2:255",
  },
};

function Editor({ id, canDelete }: { id: string | null; canDelete: boolean }) {
  const { topics: catalogue } = useTopics("admin");
  const [detail, setDetail] = useState<AdminQuestionDetail | null>(null);
  // Nothing chosen yet: the form falls back to the catalogue's first topic.
  const [category, setCategory] = useState<string | null>(null);
  const [form, setForm] = useState<QuestionInput>(EMPTY);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const chosen = category ?? catalogue[0]?.id ?? "";
  const chosenName = catalogue.find((c) => c.id === chosen)?.name ?? topicName(chosen);

  useEffect(() => {
    if (!id) return;
    let live = true;
    fetchAdminQuestion(id).then(
      (q) => {
        if (!live) return;
        setDetail(q);
        setCategory(q.category);
        setForm({
          topic: q.topic,
          difficulty: q.difficulty,
          prompt: q.prompt,
          choices: [...q.choices],
          explanation: q.explanation,
          reference: q.reference,
          countries: q.countries,
        });
      },
      (e: unknown) => live && setLoadError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [id, version]);

  const set = <K extends keyof QuestionInput>(key: K, value: QuestionInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(null);
  };
  const setChoice = (index: number, value: string) =>
    set(
      "choices",
      form.choices.map((c, i) => (i === index ? value : c)),
    );

  const submit = async () => {
    setSaving(true);
    setProblem(null);
    try {
      if (id) {
        await saveQuestion(id, form);
        setSaved("Saved. New games use it within a minute.");
        setVersion((v) => v + 1);
      } else {
        const { id: newId } = await addQuestion({ ...form, category: chosen });
        navigate(editPath(newId));
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const act = async (run: () => Promise<unknown>, message: string, after?: () => void) => {
    setProblem(null);
    try {
      await run();
      setSaved(message);
      if (after) after();
      else setVersion((v) => v + 1);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  const decide = (action: ReportAction, message: string) =>
    act(() => decideReport(id!, action), message);

  if (loadError) {
    return (
      <p className="error" role="alert">
        Couldn’t load that question. {loadError}
      </p>
    );
  }
  if (id && !detail) return <p className="admin-loading">Loading…</p>;

  const reference = REQUIRED_REFERENCE[chosen];
  return (
    <div className="admin-grid">
      <section className="admin-panel span-8" aria-labelledby="editor-title">
        <PanelHead
          id="editor-title"
          title={id ? "Edit question" : "Add a question"}
          subtitle={
            id
              ? `${id} · ${chosenName}`
              : "Checked the same way as the questions that ship with Whizard."
          }
        >
          <a className="btn btn-small" {...linkTo("/admin/content")}>
            All questions
          </a>
        </PanelHead>

        <form
          className="question-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="form-row">
            <Field label="Topic">
              {id ? (
                <input value={chosenName} disabled />
              ) : (
                <select value={chosen} onChange={(e) => setCategory(e.target.value)}>
                  {catalogue.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Level">
              <select value={form.difficulty} onChange={(e) => set("difficulty", e.target.value)}>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_NAMES[l]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Sub-topic" hint="e.g. Genesis, Rivers, Afrobeats">
              <input
                value={form.topic}
                maxLength={40}
                onChange={(e) => set("topic", e.target.value)}
                required
              />
            </Field>
          </div>

          <div className="form-field">
            <span className="form-label">Countries</span>
            <CountryButton
              className="btn btn-small country-pick"
              title="Who should get this question?"
              label="Countries"
              countries={form.countries}
              onPick={(countries) => set("countries", countries)}
            />
          </div>

          <Field label="Question" count={[form.prompt.length, PROMPT_MAX]}>
            <textarea
              value={form.prompt}
              rows={2}
              maxLength={PROMPT_MAX}
              onChange={(e) => set("prompt", e.target.value)}
              required
            />
          </Field>

          <div className="form-row two">
            {form.choices.map((choice, i) => (
              <Field
                key={i}
                label={i === 0 ? "Correct answer" : `Wrong answer ${i}`}
                tone={i === 0 ? "right" : undefined}
                count={[choice.length, CHOICE_MAX]}
              >
                <input
                  value={choice}
                  maxLength={CHOICE_MAX}
                  onChange={(e) => setChoice(i, e.target.value)}
                  required
                />
              </Field>
            ))}
          </div>

          <Field
            label="Explanation"
            hint="Shown after the answer. One or two plain sentences."
            count={[form.explanation.length, EXPLANATION_MAX]}
          >
            <textarea
              value={form.explanation}
              rows={2}
              maxLength={EXPLANATION_MAX}
              onChange={(e) => set("explanation", e.target.value)}
              required
            />
          </Field>
          <Field
            label={reference?.label ?? "Reference (optional)"}
            hint={reference?.hint ?? "Where to check it"}
          >
            <input
              value={form.reference ?? ""}
              maxLength={60}
              onChange={(e) => set("reference", e.target.value || null)}
              required={!!reference}
            />
          </Field>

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
            <button className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : id ? "Save changes" : "Add question"}
            </button>
            <a className="btn" {...linkTo("/admin/content")}>
              Cancel
            </a>
          </div>
          {id && (
            <p className="admin-note">
              New wording starts with a clean slate: earlier reports and answer numbers stay with
              the old wording.
            </p>
          )}
        </form>
      </section>

      <div className="span-4 editor-side">
        {detail && (
          <>
            <section className="admin-panel" aria-labelledby="play-title">
              <PanelHead id="play-title" title="How it plays" />
              <div className="room-stats two">
                <StatBox label="Answers" value={formatNumber(answersOf(detail))} />
                <StatBox
                  label="Right"
                  value={rightShare(detail) === null ? "–" : formatPercent(rightShare(detail)!)}
                />
              </div>
              {detail.stats && detail.stats.wrongPicks.length > 0 && (
                <ul className="share-list plain">
                  {detail.stats.wrongPicks.map((w) => (
                    <li key={w.choice}>
                      <span className="share-name">✗ {w.choice}</span>
                      <span />
                      <span className="share-value">×{w.picks}</span>
                    </li>
                  ))}
                </ul>
              )}
              {detail.stats && detail.stats.timedOut > 0 && (
                <p className="admin-note">Time ran out {detail.stats.timedOut} times.</p>
              )}
            </section>

            <section className="admin-panel" aria-labelledby="status-title">
              <PanelHead id="status-title" title="Status" />
              <p className="content-status">
                <span className={`status-pill ${PLAY[detail.play].tone}`}>
                  {PLAY[detail.play].label}
                </span>
                {ORIGIN[detail.origin] && (
                  <span className="status-pill status-admin">{ORIGIN[detail.origin]}</span>
                )}
                {detail.reports > 0 && (
                  <span className="report-count">
                    {detail.reports} {detail.reports === 1 ? "report" : "reports"}
                  </span>
                )}
              </p>
              <div className="form-actions">
                {detail.play === "in_play" ? (
                  <button
                    className="btn btn-small btn-danger"
                    onClick={() => void decide("retire", "Taken out of play.")}
                  >
                    Take out of play
                  </button>
                ) : detail.play === "reported_out" ? (
                  <button
                    className="btn btn-small"
                    onClick={() => void decide("keep", "Checked and put back in play.")}
                  >
                    It’s fine: put it back
                  </button>
                ) : (
                  <button
                    className="btn btn-small"
                    onClick={() => void decide("reopen", "Back in play.")}
                  >
                    Put back in play
                  </button>
                )}
                {detail.origin === "edited" && (
                  <button
                    className="btn btn-small"
                    onClick={() =>
                      void act(() => revertQuestion(detail.id), "Back to how it ships.")
                    }
                  >
                    Undo my edits
                  </button>
                )}
                {canDelete && detail.origin === "added" && (
                  <button
                    className="btn btn-small btn-danger"
                    onClick={() =>
                      void act(
                        () => revertQuestion(detail.id),
                        "Deleted.",
                        () => navigate("/admin/content"),
                      )
                    }
                  >
                    Delete question
                  </button>
                )}
              </div>
            </section>

            {detail.original && (
              <section className="admin-panel" aria-labelledby="original-title">
                <PanelHead id="original-title" title="How it ships" />
                <p className="report-prompt">{detail.original.prompt}</p>
                <p className="report-answer">✓ {detail.original.choices[0]}</p>
                <p className="admin-note">
                  {detail.original.choices.slice(1).join(" · ")} ·{" "}
                  {LEVEL_NAMES[detail.original.difficulty]}
                </p>
              </section>
            )}
          </>
        )}
        <Tips />
      </div>
    </div>
  );
}

/** The house rules for questions, from docs/QUESTIONS.md, in short. */
function Tips() {
  return (
    <section className="admin-panel" aria-labelledby="tips-title">
      <PanelHead id="tips-title" title="A good question" />
      <ul className="tips">
        <li>
          <strong>Certain, not likely.</strong> Only if the answer is definitely right.
        </li>
        <li>
          <strong>One right answer.</strong> Wrong answers of the same kind, plausible but clearly
          wrong. No jokes, no “all of the above”.
        </li>
        <li>
          <strong>Built to last.</strong> Nothing that goes out of date: current holders, records,
          rankings.
        </li>
        <li>
          <strong>Levels.</strong> Easy: most adults know it. Medium: someone who enjoys the
          subject. Hard: a real fan might miss it.
        </li>
      </ul>
    </section>
  );
}

function Field({
  label,
  hint,
  count,
  tone,
  children,
}: {
  label: string;
  hint?: string;
  count?: [number, number];
  tone?: "right" | undefined;
  children: ReactNode;
}) {
  return (
    <label className={tone === "right" ? "form-field right" : "form-field"}>
      <span className="form-label">
        {label}
        {count && (
          <span className={count[0] > count[1] * 0.9 ? "form-count near" : "form-count"}>
            {count[0]}/{count[1]}
          </span>
        )}
      </span>
      {children}
      {hint && <span className="form-hint">{hint}</span>}
    </label>
  );
}

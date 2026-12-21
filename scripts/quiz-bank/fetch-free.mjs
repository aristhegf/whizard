#!/usr/bin/env node
/**
 * 100% Free Whizard Quiz Question Fetcher (NO API key required).
 *
 * Pulls verified multiple-choice questions from The Trivia API (the-trivia-api.com) and
 * Open Trivia DB (opentdb.com), runs Whizard's strict length/giveaway/trigram-dedup rules,
 * and saves them to `data/generated-questions/<category>.jsonl` for `pnpm bank:import:remote`.
 *
 * Usage:
 *   pnpm bank:fetch-free
 *   pnpm bank:fetch-free -- --rounds=6 --category=science
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SHIPPED_DIR = path.join(ROOT, "packages/content/src/questions");
const OUT_DIR = path.join(ROOT, "data/generated-questions");

const DIFFICULTIES = ["easy", "medium", "hard"];

// Map Whizard categories to free public trivia API category IDs.
const FREE_MAP = {
  "general-knowledge": { triviaApi: "general_knowledge", opentdb: 9, topic: "Trivia" },
  science: { triviaApi: "science", opentdb: 17, topic: "Science" },
  history: { triviaApi: "history", opentdb: 23, topic: "History" },
  geography: { triviaApi: "geography", opentdb: 22, topic: "Geography" },
  movies: { triviaApi: "film_and_tv", opentdb: 11, topic: "Movies" },
  music: { triviaApi: "music", opentdb: 12, topic: "Music" },
  "pop-culture": { triviaApi: "society_and_culture", opentdb: 14, topic: "Pop Culture" },
  animals: { triviaApi: null, opentdb: 27, topic: "Animals" },
};

function parseArgs() {
  const args = { category: null, rounds: 5, target: 1000 };
  for (const raw of process.argv.slice(2)) {
    if (raw.startsWith("--category=")) args.category = raw.slice("--category=".length);
    else if (raw.startsWith("--rounds="))
      args.rounds = Math.max(1, Number(raw.slice("--rounds=".length)));
    else if (raw.startsWith("--target="))
      args.target = Math.max(1, Number(raw.slice("--target=".length)));
  }
  return args;
}

function decodeHtml(str) {
  return String(str ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&lsquo;|&rsquo;/g, "'")
    .replace(/&ndash;|&mdash;/g, "-")
    .replace(/&eacute;/g, "é")
    .replace(/&uuml;/g, "ü")
    .replace(/&ouml;/g, "ö")
    .replace(/&aacute;/g, "á")
    .replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú")
    .replace(/&ntilde;/g, "ñ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function normalize(text) {
  return String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function trigrams(text) {
  const padded = `  ${normalize(text)}  `;
  const grams = new Set();
  for (let i = 0; i < padded.length - 2; i++) grams.add(padded.slice(i, i + 3));
  return grams;
}

function similarity(a, b) {
  const x = trigrams(a);
  const y = trigrams(b);
  let shared = 0;
  for (const g of x) if (y.has(g)) shared++;
  return shared / (x.size + y.size - shared);
}

function loadShipped(category) {
  const file = path.join(SHIPPED_DIR, `${category}.json`);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function loadGenerated(category) {
  const file = path.join(OUT_DIR, `${category}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function appendGenerated(category, rows) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${category}.jsonl`);
  fs.appendFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
}

function buildDeduper(existing) {
  const exactPrompts = new Set();
  const byAnswer = new Map();
  const add = (q) => {
    const np = normalize(q.prompt);
    const na = normalize(q.choices[0]);
    exactPrompts.add(np);
    let list = byAnswer.get(na);
    if (!list) {
      list = [];
      byAnswer.set(na, list);
    }
    list.push(np);
  };
  for (const q of existing) add(q);
  const isDup = (q) => {
    const np = normalize(q.prompt);
    if (exactPrompts.has(np)) return true;
    const na = normalize(q.choices[0]);
    const sameAns = byAnswer.get(na);
    if (sameAns) {
      for (const prev of sameAns) {
        if (similarity(np, prev) >= 0.7) return true;
      }
    }
    return false;
  };
  return { isDup, add };
}

function validate(promptRaw, correctRaw, wrongsRaw, category, topic, difficulty) {
  const prompt = decodeHtml(promptRaw);
  const correct = decodeHtml(correctRaw);
  const wrongs = (wrongsRaw ?? []).map(decodeHtml);
  if (!prompt || prompt.length > 120) return null;
  if (wrongs.length !== 3) return null;
  const choices = [correct, ...wrongs];
  if (choices.some((c) => !c || c.length > 40)) return null;
  const normChoices = choices.map(normalize);
  if (new Set(normChoices).size !== 4) return null;
  if (` ${normalize(prompt)} `.includes(` ${normChoices[0]} `)) return null;
  const explanation = `${correct} is the correct answer.`.slice(0, 160);
  return { category, topic, difficulty, prompt, choices, explanation };
}

async function fetchTriviaApi(apiCategory, difficulty) {
  const url = `https://the-trivia-api.com/v2/questions?limit=50&categories=${encodeURIComponent(apiCategory)}&difficulties=${encodeURIComponent(difficulty)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function getOpenTdbToken() {
  try {
    const res = await fetch("https://opentdb.com/api_token.php?command=request");
    const data = await res.json();
    return data?.token ?? null;
  } catch {
    return null;
  }
}

async function fetchOpenTdb(catId, difficulty, token) {
  const tokenPart = token ? `&token=${encodeURIComponent(token)}` : "";
  const url = `https://opentdb.com/api.php?amount=50&category=${catId}&difficulty=${difficulty}&type=multiple${tokenPart}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.results) ? data.results : [];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = parseArgs();
  const cats = args.category ? [args.category] : Object.keys(FREE_MAP);
  const token = await getOpenTdbToken();
  let totalAdded = 0;

  for (const cat of cats) {
    const cfg = FREE_MAP[cat];
    if (!cfg) {
      console.log(
        `[${cat}] skipped (no free public API mapping; use Groq/Ollama/Gemini generator)`,
      );
      continue;
    }
    const existing = [...loadShipped(cat), ...loadGenerated(cat)];
    const deduper = buildDeduper(existing);

    for (const diff of DIFFICULTIES) {
      let have = existing.filter((q) => q.difficulty === diff).length;
      if (have >= args.target) continue;
      let addedHere = 0;

      // 1. The Trivia API (multiple rounds, randomized)
      if (cfg.triviaApi) {
        for (let r = 0; r < args.rounds && have < args.target; r++) {
          try {
            const batch = await fetchTriviaApi(cfg.triviaApi, diff);
            const accepted = [];
            for (const item of batch) {
              if (have + accepted.length >= args.target) break;
              const q = validate(
                item?.question?.text,
                item?.correctAnswer,
                item?.incorrectAnswers,
                cat,
                cfg.topic,
                diff,
              );
              if (!q || deduper.isDup(q)) continue;
              deduper.add(q);
              accepted.push(q);
            }
            if (accepted.length > 0) {
              appendGenerated(cat, accepted);
              existing.push(...accepted);
              have += accepted.length;
              addedHere += accepted.length;
              totalAdded += accepted.length;
            }
          } catch {
            // Continue on transient network hiccup.
          }
          await sleep(350);
        }
      }

      // 2. Open Trivia DB (respect 5s rate limit cleanly, 1 batch per cat/diff)
      if (cfg.opentdb && have < args.target) {
        try {
          const batch = await fetchOpenTdb(cfg.opentdb, diff, token);
          const accepted = [];
          for (const item of batch) {
            if (have + accepted.length >= args.target) break;
            const q = validate(
              item?.question,
              item?.correct_answer,
              item?.incorrect_answers,
              cat,
              cfg.topic,
              diff,
            );
            if (!q || deduper.isDup(q)) continue;
            deduper.add(q);
            accepted.push(q);
          }
          if (accepted.length > 0) {
            appendGenerated(cat, accepted);
            existing.push(...accepted);
            have += accepted.length;
            addedHere += accepted.length;
            totalAdded += accepted.length;
          }
        } catch {
          // Ignore transient error.
        }
        await sleep(5200);
      }

      console.log(
        `[${cat.padEnd(17)} · ${diff.padEnd(6)}] +${String(addedHere).padStart(3)} -> ${have}/${args.target}`,
      );
    }
  }

  console.log(
    `\nFree fetch complete! Added ${totalAdded.toLocaleString()} new verified questions.`,
  );
  console.log(
    "Run `pnpm bank:status` to view totals, or `pnpm bank:import:remote` to push to production D1.",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

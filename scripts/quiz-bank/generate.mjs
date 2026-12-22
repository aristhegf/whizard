#!/usr/bin/env node
/**
 * Resumable Whizard Quiz Bank Batch Generator (Gemini API).
 *
 * Generates verified, deduplicated quiz questions up to `--target` (default 1000) per difficulty
 * (`easy`, `medium`, `hard`) across all 12 categories and saves them to
 * `data/generated-questions/<category>.jsonl` (gitignored).
 *
 * Usage:
 *   pnpm bank:status
 *   GEMINI_API_KEY=... pnpm bank:generate
 *   GEMINI_API_KEY=... pnpm bank:generate -- --category=bible --difficulty=easy --target=1000
 *   GEMINI_API_KEY=... pnpm bank:generate -- --batch=40 --delay=1500
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SHIPPED_DIR = path.join(ROOT, "packages/content/src/questions");
const OUT_DIR = path.join(ROOT, "data/generated-questions");

const DIFFICULTIES = ["easy", "medium", "hard"];
const CATEGORIES = {
  animals: {
    name: "Animals",
    cover:
      "mammals, birds, reptiles, fish, insects, sea life, animal groups/young, habitats, diets, African wildlife",
    avoid: "disputed speeds/lifespans/weights, popular myths, changing conservation status",
    needsRef: false,
  },
  bible: {
    name: "Bible",
    cover:
      "Old & New Testament stories, people, places, parables, psalms, epistles (roughly 60/40 OT/NT)",
    avoid: "translation-dependent wording, denominational disputes, extra-biblical tradition",
    needsRef: true,
  },
  football: {
    name: "Football",
    cover:
      "World Cup, AFCON, Champions League history, legendary players, nationalities, classic clubs, stadiums, laws of the game, Nigerian football",
    avoid: "current managers/clubs/champions, breakable records, anything after early 2024",
    needsRef: false,
  },
  "general-knowledge": {
    name: "General Knowledge",
    cover:
      "language, everyday science, classic inventions, art, literature, world flags, food origins, sports rules, mythology",
    avoid: "current office holders, changing prices/rankings, disputed firsts",
    needsRef: false,
  },
  geography: {
    name: "Geography",
    cover:
      "capitals, countries, rivers, lakes, mountains, deserts, oceans, islands, borders, landmarks, strong Africa & Nigeria coverage",
    avoid: "population figures, largest-city claims, disputed territories",
    needsRef: false,
  },
  history: {
    name: "History",
    cover:
      "ancient civilisations, empires, world wars, revolutions, explorers, inventions, independence movements, Cold War, African & Nigerian history",
    avoid: "disputed death tolls, anything after 2020, politically contested claims",
    needsRef: false,
  },
  movies: {
    name: "Movies",
    cover:
      "famous films, directors, iconic characters, actors, animation, franchises, Best Picture winners, film firsts, Nollywood classics",
    avoid: "box-office rankings, latest releases, misquoted lines, anything after 2023",
    needsRef: false,
  },
  music: {
    name: "Music",
    cover:
      "artists, bands, classic songs & albums, instruments, music theory terms, classical composers, genres, African/Nigerian music & Afrobeat",
    avoid: "chart positions, streaming numbers, disputed credits, anything after 2023",
    needsRef: false,
  },
  "nigerian-culture": {
    name: "Nigerian Culture",
    cover:
      "languages, peoples, states & capitals, foods, festivals, attire, national symbols, landmarks, literature, Nollywood, music, history",
    avoid: "current office holders, population figures, politically sensitive claims",
    needsRef: false,
  },
  "pop-culture": {
    name: "Pop Culture",
    cover:
      "TV shows, cartoons, video games & consoles, toys, brands, superheroes, internet history, reality TV history, African/Nigerian pop culture",
    avoid: "current owners/CEOs, relationships, follower counts, anything after 2023",
    needsRef: false,
  },
  quran: {
    name: "Quran",
    cover:
      "Surahs and names, verses and stories, prophets, revelation, worship, Prophet Muhammad's life from Sira",
    avoid: "sectarian disputes, abrogation debates, translation-dependent wording",
    needsRef: true,
  },
  science: {
    name: "Science",
    cover:
      "physics, chemistry, biology, human body, earth science, astronomy, famous scientists, discoveries, SI units",
    avoid: "changing counts (e.g. moon counts), disputed figures",
    needsRef: false,
  },
};

function parseArgs() {
  const args = {
    status: false,
    category: null,
    difficulty: null,
    target: 1000,
    batch: 25,
    delay: 1500,
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  };
  for (const raw of process.argv.slice(2)) {
    if (raw === "--status") args.status = true;
    else if (raw.startsWith("--category=")) args.category = raw.slice("--category=".length);
    else if (raw.startsWith("--difficulty=")) args.difficulty = raw.slice("--difficulty=".length);
    else if (raw.startsWith("--target="))
      args.target = Math.max(1, Number(raw.slice("--target=".length)));
    else if (raw.startsWith("--batch="))
      args.batch = Math.min(60, Math.max(10, Number(raw.slice("--batch=".length))));
    else if (raw.startsWith("--delay="))
      args.delay = Math.max(0, Number(raw.slice("--delay=".length)));
    else if (raw.startsWith("--model=")) args.model = raw.slice("--model=".length);
  }
  return args;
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
  const payload = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  fs.appendFileSync(file, payload, "utf8");
}

function validateQuestion(raw, category, difficulty) {
  if (!raw || typeof raw !== "object") return null;
  const topic = String(raw.topic ?? "")
    .trim()
    .slice(0, 40);
  const prompt = String(raw.prompt ?? "").trim();
  const explanation = String(raw.explanation ?? "").trim();
  const reference = raw.reference ? String(raw.reference).trim().slice(0, 80) : undefined;
  if (!topic || !prompt || !explanation) return null;
  if (prompt.length > 120 || explanation.length > 160) return null;
  if (!Array.isArray(raw.choices) || raw.choices.length !== 4) return null;
  const choices = raw.choices.map((c) => String(c ?? "").trim());
  if (choices.some((c) => !c || c.length > 40)) return null;
  const normChoices = choices.map(normalize);
  if (new Set(normChoices).size !== 4) return null;
  const answer = normChoices[0];
  if (` ${normalize(prompt)} `.includes(` ${answer} `)) return null;
  if (CATEGORIES[category].needsRef && !reference) return null;
  return {
    category,
    topic,
    difficulty,
    prompt,
    choices,
    explanation,
    ...(reference ? { reference } : {}),
  };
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

function buildPrompt(category, difficulty, count, avoidPrompts) {
  const meta = CATEGORIES[category];
  const refRule = meta.needsRef
    ? `- EVERY question MUST include a real, accurate "reference" (e.g. "Genesis 6:14" or "Al-Baqarah 2:127").`
    : `- Omit "reference".`;
  const sampleAvoid = avoidPrompts
    .slice(-45)
    .map((p) => `- ${p}`)
    .join("\n");

  return `Generate ${count} brand-new, 100% factually certain multiple-choice trivia questions for Whizard.
Category: ${meta.name} (${category})
Difficulty: ${difficulty} (${
    difficulty === "easy"
      ? "most adults know it"
      : difficulty === "medium"
        ? "someone who enjoys the subject knows it"
        : "a true fan might still miss it"
  })
Cover diverse subtopics: ${meta.cover}.
STRICTLY AVOID: ${meta.avoid}.

Format rules (EVERY rule is validated automatically):
- Return ONLY a JSON object {"questions": [...]} where each item has: "topic" (1-3 words), "prompt" (<= 115 chars), "choices" (array of 4 strings, each <= 38 chars; index 0 MUST be the correct answer; all 4 plausible & same type; NO "All of the above"), "explanation" (1 plain sentence, <= 155 chars)${meta.needsRef ? ', "reference"' : ""}.
- The correct answer word/phrase MUST NOT appear inside the prompt.
- Every question must test a distinct fact — never repeat or rephrase any of these existing prompts:
${sampleAvoid || "(none yet)"}
${refRule}`;
}

function extractQuestions(text) {
  const cleaned = String(text ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, "$1")
    .trim();
  const tryParse = (s) => {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
    } catch {
      return null;
    }
    return null;
  };
  const direct = tryParse(cleaned);
  if (direct) return direct;
  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) {
    const arr = tryParse(cleaned.slice(arrStart, arrEnd + 1));
    if (arr) return arr;
  }
  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  if (objStart !== -1 && objEnd > objStart) {
    const obj = tryParse(cleaned.slice(objStart, objEnd + 1));
    if (obj) return obj;
  }
  return [];
}

const REQUEST_TIMEOUT_MS = 45000;

async function callOpenAICompat(url, apiKey, model, promptText, label, options = {}) {
  const { useJsonMode = true, reasoningEffort = null } = options;
  const body = {
    model,
    temperature: 0.85,
    max_tokens: 4096,
    messages: [
      {
        role: "system",
        content:
          "You output ONLY valid JSON matching the requested schema. No prose, no markdown fences.",
      },
      { role: "user", content: promptText },
    ],
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
  };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}: ${(await res.text()).slice(0, 260)}`);
  const data = await res.json();
  return extractQuestions(data?.choices?.[0]?.message?.content ?? "");
}

async function callEndpoint(endpoint, category, difficulty, count, avoidPrompts) {
  const promptText = buildPrompt(category, difficulty, count, avoidPrompts);

  if (endpoint.kind === "nvidia") {
    return callOpenAICompat(
      "https://integrate.api.nvidia.com/v1/chat/completions",
      endpoint.apiKey,
      endpoint.model,
      promptText,
      "NVIDIA",
      { useJsonMode: false },
    );
  }

  if (endpoint.kind === "cerebras") {
    const isReasoning = /qwen-3|gpt-oss|deepseek-r1/i.test(endpoint.model);
    return callOpenAICompat(
      "https://api.cerebras.ai/v1/chat/completions",
      endpoint.apiKey,
      endpoint.model,
      promptText,
      "Cerebras",
      { useJsonMode: !isReasoning },
    );
  }

  if (endpoint.kind === "mistral") {
    return callOpenAICompat(
      "https://api.mistral.ai/v1/chat/completions",
      endpoint.apiKey,
      endpoint.model,
      promptText,
      "Mistral",
      { useJsonMode: true },
    );
  }

  if (endpoint.kind === "groq") {
    const isReasoning = /gpt-oss|qwen3|deepseek-r1/i.test(endpoint.model);
    const skipJsonMode = isReasoning || /allam/i.test(endpoint.model);
    return callOpenAICompat(
      "https://api.groq.com/openai/v1/chat/completions",
      endpoint.apiKey,
      endpoint.model,
      promptText,
      "Groq",
      { useJsonMode: !skipJsonMode, reasoningEffort: isReasoning ? "low" : null },
    );
  }

  if (endpoint.kind === "ollama") {
    const host = process.env.OLLAMA_HOST || "http://127.0.0.1:11434";
    const res = await fetch(`${host}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: endpoint.model,
        stream: false,
        format: "json",
        messages: [{ role: "user", content: promptText }],
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 260)}`);
    const data = await res.json();
    return extractQuestions(data?.message?.content ?? "{}");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(endpoint.model)}:generateContent?key=${encodeURIComponent(endpoint.apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.9,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  return extractQuestions(text);
}

async function pickNvidiaModels(apiKey) {
  const preferred = [
    "meta/llama-3.3-70b-instruct",
    "meta/llama-4-maverick-17b-128e-instruct",
    "meta/llama-4-scout-17b-16e-instruct",
    "meta/llama-3.1-70b-instruct",
    "meta/llama-3.1-8b-instruct",
    "nvidia/llama-3.3-nemotron-super-49b-v1",
    "nvidia/llama-3.1-nemotron-70b-instruct",
    "qwen/qwen2.5-72b-instruct",
    "mistralai/mistral-large-2-instruct",
    "mistralai/mixtral-8x22b-instruct-v0.1",
    "mistralai/mistral-7b-instruct-v0.3",
    "google/gemma-2-27b-it",
    "deepseek-ai/deepseek-v3.1",
  ];
  let liveIds = [];
  try {
    const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const data = await res.json();
      liveIds = (data?.data ?? []).map((m) => m?.id).filter((id) => typeof id === "string");
    }
  } catch {
    // Fall back to curated defaults if /v1/models is temporarily unreachable.
  }
  let ordered =
    liveIds.length > 0 ? preferred.filter((name) => liveIds.includes(name)) : [...preferred];
  if (ordered.length === 0) {
    ordered = liveIds
      .filter(
        (id) =>
          /instruct|chat|llama|qwen|mistral|gemma/i.test(id) &&
          !/embed|rerank|vision|vl|guard|reward|parse|ocr|audio|whisper|flux|sdxl|cosmos|video|image|translate|riva|omni|ultra|550b|reasoning/i.test(
            id,
          ),
      )
      .slice(0, 8);
  }
  if (ordered.length === 0) ordered = [...preferred];
  const requested = process.env.NVIDIA_MODEL?.trim();
  if (requested) {
    return [requested, ...ordered.filter((id) => id !== requested)];
  }
  return ordered;
}

async function pickCerebrasModels(apiKey) {
  const preferred = ["llama-3.3-70b", "qwen-3-32b", "llama3.1-8b", "gpt-oss-120b"];
  let liveIds = [];
  try {
    const res = await fetch("https://api.cerebras.ai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const data = await res.json();
      liveIds = (data?.data ?? []).map((m) => m?.id).filter((id) => typeof id === "string");
    }
  } catch {
    // Fall back to curated defaults.
  }
  const ordered =
    liveIds.length > 0
      ? [
          ...preferred.filter((name) => liveIds.includes(name)),
          ...liveIds.filter((id) => !preferred.includes(id)),
        ]
      : [...preferred];
  const requested = process.env.CEREBRAS_MODEL?.trim();
  if (requested) {
    return [requested, ...ordered.filter((id) => id !== requested)];
  }
  return ordered;
}

async function pickGroqModels(apiKey) {
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    if (process.env.GROQ_MODEL) return [process.env.GROQ_MODEL];
    throw new Error(`Groq models list HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  const ids = (data?.data ?? [])
    .map((m) => m?.id)
    .filter(
      (id) =>
        typeof id === "string" &&
        !/whisper|tts|guard|prompt-guard|safeguard|embed|vision|orpheus|playai|compound/i.test(id),
    );
  // Highest-TPM fast chat models first so rotation stays blazing fast.
  const preferred = [
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "llama-3.1-8b-instant",
    "llama-3.3-70b-versatile",
    "qwen/qwen3-32b",
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
  ];
  const ordered = [
    ...preferred.filter((name) => ids.includes(name)),
    ...ids.filter((id) => !preferred.includes(id)),
  ];
  if (ordered.length === 0) {
    throw new Error("No active chat models found on your Groq account.");
  }
  const requested = process.env.GROQ_MODEL?.trim();
  if (requested) {
    if (ordered.includes(requested)) {
      return [requested, ...ordered.filter((id) => id !== requested)];
    }
    console.warn(
      `Warning: GROQ_MODEL="${requested}" is not available on your Groq account. Ignoring it and using: ${ordered.join(", ")}`,
    );
  }
  return ordered;
}

function parseRetryAfterMs(message) {
  const secMatch = message.match(/try again in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (secMatch) return Math.ceil(Number(secMatch[1]) * 1000) + 600;
  const msMatch = message.match(/try again in\s+(\d+(?:\.\d+)?)\s*ms/i);
  if (msMatch) return Math.ceil(Number(msMatch[1])) + 600;
  return 15000;
}

async function resolvePool(args) {
  const endpoints = [];
  const add = (kind, apiKey, models) => {
    for (const model of models) {
      endpoints.push({ kind, apiKey, model, key: `${kind}:${model}` });
    }
  };

  if (process.env.NVIDIA_API_KEY) {
    const models = await pickNvidiaModels(process.env.NVIDIA_API_KEY);
    add("nvidia", process.env.NVIDIA_API_KEY, models);
  }
  if (process.env.CEREBRAS_API_KEY) {
    const models = await pickCerebrasModels(process.env.CEREBRAS_API_KEY);
    add("cerebras", process.env.CEREBRAS_API_KEY, models);
  }
  if (process.env.MISTRAL_API_KEY) {
    const model = process.env.MISTRAL_MODEL || "mistral-small-latest";
    add("mistral", process.env.MISTRAL_API_KEY, [model]);
  }
  if (process.env.GROQ_API_KEY) {
    try {
      const models = await pickGroqModels(process.env.GROQ_API_KEY);
      add("groq", process.env.GROQ_API_KEY, models);
    } catch (err) {
      console.warn(`Warning: skipping Groq (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (process.env.OLLAMA_MODEL) {
    add("ollama", "", [process.env.OLLAMA_MODEL]);
  }
  if (process.env.GEMINI_API_KEY) {
    add("gemini", process.env.GEMINI_API_KEY, [args.model]);
  }

  if (endpoints.length === 0) return null;
  return {
    endpoints,
    index: 0,
    cooldowns: new Map(),
  };
}

function nextReadyIndex(pool, startOffset = 1) {
  const now = Date.now();
  const len = pool.endpoints.length;
  for (let offset = startOffset; offset < len + startOffset; offset++) {
    const idx = (pool.index + offset) % len;
    const ep = pool.endpoints[idx];
    if ((pool.cooldowns.get(ep.key) ?? 0) <= now) return idx;
  }
  return -1;
}

function printStatus(target) {
  console.log(`\nWhizard Quiz Bank Progress (target: ${target} per difficulty)\n`);
  console.log("Category             Easy           Medium         Hard           Total");
  console.log("-".repeat(74));
  let grandTotal = 0;
  let grandTarget = 0;
  for (const cat of Object.keys(CATEGORIES)) {
    const all = [...loadShipped(cat), ...loadGenerated(cat)];
    const c = { easy: 0, medium: 0, hard: 0 };
    for (const q of all) c[q.difficulty] = (c[q.difficulty] || 0) + 1;
    const sum = c.easy + c.medium + c.hard;
    grandTotal += sum;
    grandTarget += target * 3;
    const fmt = (n) => `${n}/${target}`.padEnd(14);
    console.log(`${cat.padEnd(20)} ${fmt(c.easy)} ${fmt(c.medium)} ${fmt(c.hard)} ${sum}`);
  }
  console.log("-".repeat(74));
  console.log(`GRAND TOTAL: ${grandTotal.toLocaleString()} / ${grandTarget.toLocaleString()}\n`);
}

async function main() {
  const args = parseArgs();
  if (args.status) {
    printStatus(args.target);
    return;
  }

  const pool = await resolvePool(args);
  if (!pool) {
    console.error(
      "Set one or more of: NVIDIA_API_KEY (build.nvidia.com), CEREBRAS_API_KEY (cloud.cerebras.ai), MISTRAL_API_KEY, GROQ_API_KEY, OLLAMA_MODEL, or GEMINI_API_KEY.",
    );
    console.error("Or run `pnpm bank:fetch-free` for free trivia questions with zero API key!");
    process.exitCode = 1;
    return;
  }
  const providersSummary = [...new Set(pool.endpoints.map((e) => e.kind))].join(" + ");
  console.log(
    `Using pool (${providersSummary}) — rotating ${pool.endpoints.length} model(s):\n  ${pool.endpoints.map((e) => e.key).join(", ")}`,
  );

  const cats = args.category ? [args.category] : Object.keys(CATEGORIES);
  const diffs = args.difficulty ? [args.difficulty] : DIFFICULTIES;

  for (const cat of cats) {
    if (!CATEGORIES[cat]) {
      console.error(`Unknown category: ${cat}`);
      process.exitCode = 1;
      return;
    }
    const shipped = loadShipped(cat);
    const generated = loadGenerated(cat);
    const all = [...shipped, ...generated];
    const deduper = buildDeduper(all);

    for (const diff of diffs) {
      if (!DIFFICULTIES.includes(diff)) {
        console.error(`Unknown difficulty: ${diff}`);
        process.exitCode = 1;
        return;
      }
      let have = all.filter((q) => q.difficulty === diff).length;
      console.log(`\n[${cat} · ${diff}] starting at ${have}/${args.target}`);
      let emptyStreaks = 0;

      while (have < args.target) {
        const need = Math.min(args.batch, args.target - have);
        const avoid = all.filter((q) => q.difficulty === diff).map((q) => q.prompt);
        const current = pool.endpoints[pool.index];
        try {
          const rawBatch = await callEndpoint(current, cat, diff, need + 8, avoid);
          const accepted = [];
          for (const raw of rawBatch) {
            if (have + accepted.length >= args.target) break;
            const valid = validateQuestion(raw, cat, diff);
            if (!valid || deduper.isDup(valid)) continue;
            deduper.add(valid);
            accepted.push(valid);
          }
          if (accepted.length > 0) {
            appendGenerated(cat, accepted);
            all.push(...accepted);
            have += accepted.length;
            emptyStreaks = 0;
            console.log(
              `  +${accepted.length} accepted (${current.key}) -> ${have}/${args.target}`,
            );
            // Spread load across the pool so individual models stay below TPM limits.
            if (pool.endpoints.length > 1) {
              const nextIdx = nextReadyIndex(pool, 1);
              if (nextIdx !== -1) pool.index = nextIdx;
            }
          } else {
            emptyStreaks++;
            console.log(`  +0 accepted (${current.key}, retry ${emptyStreaks}/3)`);
            if (pool.endpoints.length > 1) {
              const nextIdx = nextReadyIndex(pool, 1);
              if (nextIdx !== -1) pool.index = nextIdx;
            }
            if (emptyStreaks >= 3) {
              console.warn(`  Stopping [${cat} · ${diff}] after 3 empty batches.`);
              break;
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/HTTP 429/.test(msg)) {
            const waitMs = parseRetryAfterMs(msg);
            pool.cooldowns.set(current.key, Date.now() + waitMs);
            const nextIdx = nextReadyIndex(pool, 1);
            if (nextIdx !== -1 && nextIdx !== pool.index) {
              pool.index = nextIdx;
              console.log(
                `  429 on ${current.key} -> rotating to ${pool.endpoints[pool.index].key}`,
              );
              await new Promise((r) => setTimeout(r, 400));
            } else {
              let bestIdx = pool.index;
              let earliest = Infinity;
              for (let i = 0; i < pool.endpoints.length; i++) {
                const until = pool.cooldowns.get(pool.endpoints[i].key) ?? 0;
                if (until < earliest) {
                  earliest = until;
                  bestIdx = i;
                }
              }
              pool.index = bestIdx;
              const sleepMs = Math.max(1000, earliest - Date.now());
              console.log(
                `  429 all models cooling -> waiting ${(sleepMs / 1000).toFixed(1)}s for ${pool.endpoints[pool.index].key}`,
              );
              await new Promise((r) => setTimeout(r, sleepMs));
            }
            continue;
          }
          if (
            /HTTP 404|model_not_found|model_decommissioned/i.test(msg) &&
            pool.endpoints.length > 1
          ) {
            pool.endpoints = pool.endpoints.filter((e) => e.key !== current.key);
            pool.index = pool.index % pool.endpoints.length;
            console.warn(
              `  ${current.key} unavailable -> dropping it and switching to ${pool.endpoints[pool.index].key}`,
            );
            continue;
          }
          if (/HTTP 401|HTTP 402|HTTP 403/.test(msg)) {
            const remaining = pool.endpoints.filter((e) => e.kind !== current.kind);
            if (remaining.length > 0) {
              pool.endpoints = remaining;
              pool.index = 0;
              console.warn(
                `  Auth/billing error on ${current.kind} -> dropping ${current.kind} and continuing with ${pool.endpoints[0].key}`,
              );
              continue;
            }
            console.error(`  Batch error: ${msg}`);
            process.exitCode = 1;
            return;
          }
          if (
            /TimeoutError|AbortError|timed out|aborted due to timeout|HTTP 5\d\d/i.test(msg) &&
            pool.endpoints.length > 1
          ) {
            pool.cooldowns.set(current.key, Date.now() + 60000);
            const nextIdx = nextReadyIndex(pool, 1);
            pool.index = nextIdx !== -1 ? nextIdx : (pool.index + 1) % pool.endpoints.length;
            console.warn(
              `  Slow/5xx on ${current.key} -> cooling 60s, rotating to ${pool.endpoints[pool.index].key}`,
            );
            continue;
          }
          console.error(`  Batch error (${current.key}): ${msg}`);
          if (pool.endpoints.length > 1) {
            const nextIdx = nextReadyIndex(pool, 1);
            if (nextIdx !== -1) pool.index = nextIdx;
          }
          await new Promise((r) => setTimeout(r, Math.max(2500, args.delay)));
        }
        if (have < args.target && args.delay > 0) {
          await new Promise((r) => setTimeout(r, args.delay));
        }
      }
    }
  }

  printStatus(args.target);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

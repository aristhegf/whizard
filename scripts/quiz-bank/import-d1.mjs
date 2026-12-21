#!/usr/bin/env node
/**
 * Bulk-imports generated Whizard quiz questions (`data/generated-questions/*.jsonl`) into D1
 * (`custom_questions` table) using chunked `INSERT OR IGNORE` SQL batches executed via Wrangler.
 *
 * Usage:
 *   pnpm bank:import:local
 *   pnpm bank:import:remote
 *   node scripts/quiz-bank/import-d1.mjs --remote --category=bible
 *   node scripts/quiz-bank/import-d1.mjs --local --dry-run
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const IN_DIR = path.join(ROOT, "data/generated-questions");
const SQL_DIR = path.join(IN_DIR, "_sql");
const SERVER_DIR = path.join(ROOT, "apps/server");
const CHUNK_SIZE = 250;

function parseArgs() {
  const args = { remote: false, category: null, dryRun: false, config: null };
  for (const raw of process.argv.slice(2)) {
    if (raw === "--remote") args.remote = true;
    else if (raw === "--local") args.remote = false;
    else if (raw === "--dry-run") args.dryRun = true;
    else if (raw.startsWith("--category=")) args.category = raw.slice("--category=".length);
    else if (raw.startsWith("--config=")) args.config = raw.slice("--config=".length);
  }
  return args;
}

function resolveRemoteConfig(explicit) {
  if (explicit) return explicit;
  const localCfg = path.join(SERVER_DIR, "wrangler.jsonc");
  const raw = fs.existsSync(localCfg) ? fs.readFileSync(localCfg, "utf8") : "";
  if (!raw.includes("00000000-0000-0000-0000-000000000000")) return null;
  // In a sibling git worktree, check the primary checkout's wrangler.jsonc (read-only).
  const sibling = path.resolve(ROOT, "../whizard/apps/server/wrangler.jsonc");
  if (fs.existsSync(sibling)) {
    const sibRaw = fs.readFileSync(sibling, "utf8");
    if (!sibRaw.includes("00000000-0000-0000-0000-000000000000")) return sibling;
  }
  return null;
}

const sqlStr = (value) => (value == null ? "NULL" : `'${String(value).replace(/'/g, "''")}'`);

function main() {
  const args = parseArgs();
  if (!fs.existsSync(IN_DIR)) {
    console.error(
      "No generated questions found in data/generated-questions/. Run pnpm bank:generate first.",
    );
    process.exit(1);
  }

  const files = fs
    .readdirSync(IN_DIR)
    .filter((f) => f.endsWith(".jsonl"))
    .filter((f) => !args.category || f === `${args.category}.jsonl`)
    .sort();

  if (files.length === 0) {
    console.error("No matching .jsonl files found to import.");
    process.exit(1);
  }

  fs.mkdirSync(SQL_DIR, { recursive: true });
  const now = Date.now();
  let totalImported = 0;

  for (const file of files) {
    const category = file.replace(/\.jsonl$/, "");
    const rows = fs
      .readFileSync(path.join(IN_DIR, file), "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    const counts = { easy: 0, medium: 0, hard: 0 };
    const chunks = [];
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      chunks.push(rows.slice(i, i + CHUNK_SIZE));
    }

    console.log(`[${category}] ${rows.length} questions -> ${chunks.length} SQL chunk(s)`);
    chunks.forEach((chunk, chunkIdx) => {
      const stmts = chunk.map((q) => {
        counts[q.difficulty] = (counts[q.difficulty] || 0) + 1;
        const seq = String(counts[q.difficulty]).padStart(4, "0");
        const id = `${category}-gen-${q.difficulty}-${seq}`;
        return `INSERT OR IGNORE INTO custom_questions (id, category, topic, difficulty, prompt, choices, explanation, reference, created_at, updated_at, updated_by) VALUES (${sqlStr(id)}, ${sqlStr(q.category)}, ${sqlStr(q.topic)}, ${sqlStr(q.difficulty)}, ${sqlStr(q.prompt)}, ${sqlStr(JSON.stringify(q.choices))}, ${sqlStr(q.explanation)}, ${sqlStr(q.reference ?? null)}, ${now}, ${now}, 'generator');`;
      });
      const sqlFile = path.join(
        SQL_DIR,
        `${category}-${String(chunkIdx + 1).padStart(3, "0")}.sql`,
      );
      fs.writeFileSync(sqlFile, stmts.join("\n") + "\n", "utf8");

      if (!args.dryRun) {
        const wranglerJs = path.join(SERVER_DIR, "node_modules/wrangler/bin/wrangler.js");
        const remoteConfig = args.remote ? resolveRemoteConfig(args.config) : null;
        const wranglerArgs = [
          wranglerJs,
          "d1",
          "execute",
          "DB",
          "--yes",
          ...(remoteConfig ? ["--config", remoteConfig] : []),
          args.remote ? "--remote" : "--local",
          ...(args.remote ? [] : ["--persist-to", "../web/.wrangler/state"]),
          "--file",
          sqlFile,
        ];
        execFileSync(process.execPath, wranglerArgs, {
          cwd: SERVER_DIR,
          stdio: "inherit",
        });
      }
      totalImported += chunk.length;
    });
  }

  console.log(
    `\nDone! ${args.dryRun ? "Prepared SQL for" : "Imported"} ${totalImported.toLocaleString()} questions (${args.remote ? "REMOTE production D1" : "local D1"}).`,
  );
}

main();

import { describe, expect, it } from "vitest";

describe("the levels and countries given to people already added", () => {
  it("go by name over what they had, which is kept, and leave anyone else alone", async () => {
    // Named at run time, so the Worker's type check doesn't look for Node's modules.
    const [sqliteModule, fsModule] = ["node:sqlite", "node:fs"];
    const { DatabaseSync } = (await import(sqliteModule)) as {
      DatabaseSync: new (path: string) => {
        exec(sql: string): void;
        prepare(sql: string): { all(): Record<string, unknown>[] };
      };
    };
    const fs = (await import(fsModule)) as {
      readdirSync(path: URL): string[];
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const folder = new URL("../migrations/", (import.meta as ImportMeta & { url: string }).url);
    const db = new DatabaseSync(":memory:");
    const files = fs.readdirSync(folder).filter((f) => f.endsWith(".sql"));
    const run = (file: string) => db.exec(fs.readFileSync(new URL(file, folder), "utf8"));
    files.filter((f) => f < "0047").forEach(run);
    const person = (id: string, name: string) =>
      db.exec(
        `INSERT INTO whose_eyes_people (id, topic, name, answers, eyes, eyes_type, eyes_key, photo, photo_type,
          photo_key, author, license, license_url, source, created_at) VALUES
         ('${id}', 'nigerian-politics', '${name}', '[]', x'00', 'image/webp', 'e-${id}', x'00', 'image/jpeg',
          'p-${id}', '', '', '', '', 1)`,
      );
    person("obama", "Barack OBAMA ");
    person("burna", "Burna Boy");
    person("cousin", "My Cousin");
    db.exec(
      `INSERT INTO whose_eyes_difficulty VALUES ('whose-eyes-up-obama', 'insane', 1, 'x'), ('whose-eyes-up-cousin', 'hard', 1, 'x');
       INSERT INTO content_countries VALUES ('whose-eyes-up-obama', 'whose-eyes', '["NG"]', 1, NULL);`,
    );
    files.filter((f) => f.startsWith("0047")).forEach(run);

    const rows = (sql: string) =>
      db
        .prepare(sql)
        .all()
        .map((r) => Object.values(r));
    expect(
      rows("SELECT person_id, difficulty FROM whose_eyes_difficulty ORDER BY person_id"),
    ).toEqual([
      ["whose-eyes-up-burna", "easy"],
      ["whose-eyes-up-cousin", "hard"],
      ["whose-eyes-up-obama", "easy"],
    ]);
    expect(
      rows(
        "SELECT item_id, countries FROM content_countries WHERE scope = 'whose-eyes' ORDER BY 1",
      ),
    ).toEqual([
      ["whose-eyes-up-burna", '["NG","general"]'],
      ["whose-eyes-up-obama", '["US","general"]'],
    ]);
    expect(rows("SELECT * FROM whose_eyes_marks_before ORDER BY person_id")).toEqual([
      ["whose-eyes-up-burna", null, null],
      ["whose-eyes-up-cousin", "hard", null],
      ["whose-eyes-up-obama", "insane", '["NG"]'],
    ]);
  });
});

// readback.json read strictly: what the tool wrote is accepted byte for byte, and a file that was
// changed by anything else is refused with one clear line.
import assert from "node:assert/strict";
import { rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseReadBack, renderReadBack, type ReadBack } from "../../src/readback/record-file.ts";
import { checksumOf } from "../../src/readback/sealed-json.ts";
import { makeBell, read, readBack, readBackAll, scratchFile, withWorkspace, write } from "./helpers.ts";

const AGAINST = { spec: "a".repeat(64), goals: "b".repeat(64), world: "c".repeat(64) };

const RECORD: ReadBack = {
  factory: 1,
  component: "bell",
  goals: [
    { goal: 1, sentence: "The bell rings at most once.", reading: "Guarantees: at most one ring.\nEmpty: no", comparison: "same", comparedBy: "agent", against: AGAINST, resolution: null },
    { goal: 2, sentence: "The bell never rings unasked.", reading: "Guarantees: less.", comparison: "narrower", comparedBy: "agent", against: AGAINST, resolution: { choice: "keep-lean", by: "the person" } },
  ],
  findings: [
    { id: 1, goal: null, finding: "Finding: nothing has to ring.", against: AGAINST, status: "open", by: null },
    { id: 2, goal: 2, finding: "Finding: two ids collide.", against: AGAINST, status: "accepted", by: "the person" },
  ],
};

/** The record as plain data, changed by `change`, and written the way the tool writes: sorted keys, indented, with a fresh checksum. */
function forged(change: (data: Record<string, unknown>) => void): string {
  const data = JSON.parse(JSON.stringify(RECORD)) as Record<string, unknown>;
  change(data);
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sorted);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sorted((value as Record<string, unknown>)[key])]),
    );
  };
  return `${JSON.stringify(sorted({ ...data, checksum: checksumOf(data) }), null, 2)}\n`;
}

function problemsOf(text: string): string[] {
  const parsed = parseReadBack(text, "bell");
  return parsed.ok ? [] : parsed.problems;
}

function goal(data: Record<string, unknown>, index: number): Record<string, unknown> {
  return (data["goals"] as Record<string, unknown>[])[index] ?? {};
}

function finding(data: Record<string, unknown>, index: number): Record<string, unknown> {
  return (data["findings"] as Record<string, unknown>[])[index] ?? {};
}

test("what the tool renders, the strict reader accepts, and gives back the same record", () => {
  const text = renderReadBack(RECORD);
  assert.deepEqual(parseReadBack(text, "bell"), { ok: true, value: RECORD });
  assert.equal(text.endsWith("}\n"), true);
  assert.equal(text.includes("\r"), false);
  // The test's own writer agrees with the tool's, so the forgeries below differ only where they say.
  assert.equal(forged(() => {}), text);
  assert.equal(renderReadBack(JSON.parse(JSON.stringify(RECORD)) as ReadBack), text);
});

test("one word changed by hand breaks the checksum", () => {
  const text = renderReadBack(RECORD);
  for (const [from, to] of [
    ['"comparison": "narrower"', '"comparison": "same"'],
    ['"status": "open"', '"status": "handled"'],
    ['"choice": "keep-lean"', '"choice": "change-lean"'],
    ["Guarantees: less.", "Guarantees: all of it."],
    [`"spec": "${AGAINST.spec}"`, `"spec": "${"d".repeat(64)}"`],
  ] as const) {
    assert.equal(text.includes(from), true, from);
    const problems = problemsOf(text.replace(from, to));
    assert.equal(problems.length, 1, from);
    assert.match(problems[0] ?? "", /^readback\.json: /);
  }
  assert.deepEqual(problemsOf(text.replace("Guarantees: less.", "Guarantees: all of it.")), ["readback.json: the checksum does not match the content, so something other than read-back.ts changed the file"]);
});

test("a file with the right checksum and another layout is refused: accepted text has one byte form", () => {
  const text = renderReadBack(RECORD);
  assert.deepEqual(problemsOf(JSON.stringify(JSON.parse(text))), ["readback.json is not byte for byte what read-back.ts writes"]);
  assert.deepEqual(problemsOf(`${text}\n`), ["readback.json is not byte for byte what read-back.ts writes"]);
  assert.deepEqual(problemsOf(text.replace("\n", "\r\n")), ["readback.json is not byte for byte what read-back.ts writes"]);
});

test("text that is not strict JSON is refused, a key written twice included", () => {
  const text = renderReadBack(RECORD);
  assert.match(problemsOf("")[0] ?? "", /^readback\.json is not strict JSON/);
  assert.match(problemsOf("[]\n")[0] ?? "", /^readback\.json: the file must be an object/);
  assert.match(problemsOf(text.replace('"component": "bell",', '"component": "bell",\n  "component": "bell",'))[0] ?? "", /^readback\.json is not strict JSON: duplicate key "component"/);
  assert.match(problemsOf(text.slice(0, -3))[0] ?? "", /^readback\.json is not strict JSON/);
});

test("every field is held to its form, even under a matching checksum", () => {
  const cases: readonly (readonly [string, (data: Record<string, unknown>) => void, RegExp])[] = [
    ["an unknown key", (data) => void (data["approved"] = true), /^readback\.json: approved is an unknown key$/],
    ["a missing key", (data) => void delete data["findings"], /^readback\.json: findings is missing$/],
    ["another format version", (data) => void (data["factory"] = 2), /^readback\.json: factory must be 1, found 2$/],
    ["another component", (data) => void (data["component"] = "gong"), /^readback\.json: component is "gong" but the folder is "bell"$/],
    ["a name that is no component", (data) => void (data["component"] = "../bell"), /^readback\.json: component must be a component name/],
    ["goals that are no list", (data) => void (data["goals"] = {}), /^readback\.json: goals must be a list/],
    ["an unknown comparison", (data) => void (goal(data, 0)["comparison"] = "close"), /^readback\.json: goals\[0\]\.comparison must be one of same, narrower, different, empty, found "close"$/],
    ["an unknown key in a goal", (data) => void (goal(data, 0)["approved"] = true), /^readback\.json: goals\[0\]\.approved is an unknown key$/],
    ["a goal number that is no number", (data) => void (goal(data, 0)["goal"] = "1"), /^readback\.json: goals\[0\]\.goal must be a whole number from 1 up/],
    ["a goal read twice", (data) => void (goal(data, 1)["goal"] = 1), /^readback\.json: goals\[1\]\.goal is 1 after 1 \(one reading per goal, in order\)$/],
    ["goals out of order", (data) => void ((goal(data, 0)["goal"] = 2), (goal(data, 1)["goal"] = 1)), /^readback\.json: goals\[1\]\.goal is 1 after 2/],
    ["a resolution on a reading that is same", (data) => void (goal(data, 0)["resolution"] = { choice: "keep-lean", by: "the person" }), /^readback\.json: goals\[0\] has a resolution although its comparison is same$/],
    ["an unknown choice", (data) => void (goal(data, 1)["resolution"] = { choice: "accept", by: "the person" }), /^readback\.json: goals\[1\]\.resolution\.choice must be one of keep-lean, change-lean, change-sentence/],
    ["a choice by nobody", (data) => void (goal(data, 1)["resolution"] = { choice: "keep-lean", by: "" }), /^readback\.json: goals\[1\]\.resolution\.by is empty$/],
    ["a resolution that is no object", (data) => void (goal(data, 1)["resolution"] = "keep-lean"), /^readback\.json: goals\[1\]\.resolution must be an object/],
    ["a hash that is no hash", (data) => void ((goal(data, 0)["against"] as Record<string, unknown>)["spec"] = "ABC"), /^readback\.json: goals\[0\]\.against\.spec must be 64 lowercase hex digits/],
    ["a hash left out", (data) => void delete (goal(data, 0)["against"] as Record<string, unknown>)["world"], /^readback\.json: goals\[0\]\.against\.world is missing$/],
    ["a reading with a tab", (data) => void (goal(data, 0)["reading"] = "a\tb"), /^readback\.json: goals\[0\]\.reading holds a tab/],
    ["an empty reading", (data) => void (goal(data, 0)["reading"] = ""), /^readback\.json: goals\[0\]\.reading is empty$/],
    ["a sentence over two lines", (data) => void (goal(data, 0)["sentence"] = "one\ntwo"), /^readback\.json: goals\[0\]\.sentence: the sentence holds a tab, another control character or an invisible character$/],
    ["a comparer with no name", (data) => void (goal(data, 0)["comparedBy"] = " "), /^readback\.json: goals\[0\]\.comparedBy starts or ends with a space$/],
    ["finding ids that skip", (data) => void (finding(data, 1)["id"] = 3), /^readback\.json: findings\[1\]\.id must be 2 \(finding ids run 1, 2, 3 in order\), found 3$/],
    ["an unknown finding status", (data) => void (finding(data, 0)["status"] = "closed"), /^readback\.json: findings\[0\]\.status must be one of open, handled, accepted/],
    ["an open finding that names who marked it", (data) => void (finding(data, 0)["by"] = "the person"), /^readback\.json: findings\[0\] is open and yet names who marked it$/],
    ["a marked finding that names nobody", (data) => void (finding(data, 1)["by"] = null), /^readback\.json: findings\[1\] is accepted and names nobody who marked it$/],
    ["a finding about goal zero", (data) => void (finding(data, 0)["goal"] = 0), /^readback\.json: findings\[0\]\.goal must be a whole number from 1 up/],
  ];
  for (const [name, change, pattern] of cases) {
    const problems = problemsOf(forged(change));
    assert.equal(problems.length >= 1, true, `${name}: accepted`);
    assert.equal(problems.some((problem) => pattern.test(problem)), true, `${name}: ${problems.join(" | ")}`);
    for (const problem of problems) assert.equal(problem.includes("\n"), false, name);
  }
});

test("a missing checksum, or one that is not a hash, is a problem of its own", () => {
  const withoutChecksum = `${JSON.stringify(JSON.parse(JSON.stringify(RECORD)), null, 2)}\n`;
  assert.deepEqual(problemsOf(withoutChecksum), ["readback.json: checksum is missing"]);
  const text = renderReadBack(RECORD);
  const checksum = checksumOf(RECORD);
  assert.match(problemsOf(text.replace(checksum, checksum.toUpperCase()))[0] ?? "", /^readback\.json: checksum must be 64 lowercase hex digits/);
});

test("the limit, stated: a forgery that recomputes the checksum and keeps the form is accepted", () => {
  // The checksum catches an edit; it is not a signature. This test fixes that in place, so nobody reads more into it.
  const lazy = forged((data) => void (goal(data, 1)["comparison"] = "same"));
  assert.deepEqual(problemsOf(lazy), ["readback.json: goals[1] has a resolution although its comparison is same"]);
  const careful = forged((data) => {
    goal(data, 1)["comparison"] = "same";
    goal(data, 1)["resolution"] = null;
  });
  assert.deepEqual(problemsOf(careful), []);
});

test("a tampered readback.json in a component stops status, record and freeze alike", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    write(dir, "readback.json", read(dir, "readback.json").replace('"comparison": "narrower"', '"comparison": "same"'));

    const status = readBack(workspace, "status", "bell");
    assert.equal(status.code, 1);
    assert.equal(
      status.stdout,
      "BLOCKED readback.json cannot be used: readback.json: the checksum does not match the content, so something other than read-back.ts changed the file; next: the person decides whether readback.json is restored from version control or deleted; after a deletion the read-back starts again\nREAD-BACK blocked (1)\n",
    );
    const again = readBack(workspace, "record", "bell", "--goal", "1", "--reading", scratchFile(workspace, "r.txt", "A reading."), "--comparison", "same");
    assert.equal(again.code, 1);
    assert.match(again.stdout, /^REFUSED record readback\.json: the checksum does not match the content, .*; next: the person decides/);
    const marked = readBack(workspace, "resolve", "bell", "--goal", "2", "--choice", "keep-lean", "--by", "the person");
    assert.equal(marked.code, 1);
    // The tampered file is left as it is for the person to look at.
    assert.equal(read(dir, "readback.json").includes('"comparison": "same",\n      "goal": 2'), true);
  });
});

test("readback.json behind a link is not read", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    const text = read(dir, "readback.json");
    // Replace the file by a link to a valid record somewhere else.
    const elsewhere = scratchFile(workspace, "elsewhere.json", text);
    rmSync(join(dir, "readback.json"));
    symlinkSync(elsewhere, join(dir, "readback.json"));
    const status = readBack(workspace, "status", "bell");
    assert.equal(status.code, 1);
    assert.match(status.stdout, /^BLOCKED readback\.json cannot be used: readback\.json is a symlink; next: the person /);
  });
});

// Shared by the fast tests of the rows: a temporary components folder, the bell of the read-back
// tests with a rows.json, and the table the driver would print for the bell, computed here in
// TypeScript from the bell's two checks, so that generation and the witness search can be tested
// without Lean. The Lean-running tests (tests/lean/rows/) run the real driver.
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run as runRowsBin } from "../../bin/rows.ts";
import type { Outcome } from "../../src/readback/args.ts";
import { renderRows, type RowsRecord } from "../../src/rows/record.ts";
import { key, type Table, type TableWorld } from "../../src/rows/table.ts";
import { makeBell, write, type Workspace } from "../readback/helpers.ts";

export const PRESS = "Spec.Call.press";
export const NOISE = "Spec.Call.noise";
export const RING = "Spec.Response.ring";
export const SILENT = "Spec.Response.silent";

/** Runs `body` with a fresh workspace and removes it afterwards. */
export function withRowsWorkspace<T>(body: (workspace: Workspace) => T): T {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-rows-")));
  const workspace: Workspace = { components: join(root, "components"), transient: join(root, "transient"), scratch: join(root, "scratch") };
  mkdirSync(workspace.components);
  mkdirSync(workspace.scratch);
  try {
    return body(workspace);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** The read-back tests' bell, with `record` as its rows.json when one is given. Returns its folder. */
export function bellWithRows(workspace: Workspace, record: RowsRecord | null = null): string {
  const dir = makeBell(workspace);
  if (record !== null) write(dir, "rows.json", renderRows(record));
  return dir;
}

export function rows(workspace: Workspace, ...args: string[]): Outcome {
  return runRowsBin([...args, "--components-dir", workspace.components]);
}

/** Every list over `items` of length `k`. */
function vectors(items: readonly string[], k: number): string[][] {
  if (k === 0) return [[]];
  return vectors(items, k - 1).flatMap((v) => items.map((x) => [...v, x]));
}

/** The bell's checks, as Check.lean of the sample states them. */
const ringCount = (rs: readonly string[]): number => rs.filter((r) => r === RING).length;
export const BELL_CHECKS: Readonly<Record<number, (calls: readonly string[], pressed: boolean, rs: readonly string[]) => boolean>> = {
  1: (calls, _pressed, rs) => !calls.includes(PRESS) || ringCount(rs) === 1,
  2: (_calls, pressed, rs) => pressed || ringCount(rs) === 0,
};

/**
 * The table the driver prints for the bell up to `bound` calls, for the checks of `goals`: what
 * src/rows/table.ts reads, built from the same definitions in TypeScript.
 */
export function bellTable(bound: number, goals: readonly number[] = [1, 2]): Table {
  const worlds: TableWorld[] = [];
  const fails = new Map<string, number[]>();
  for (let n = 0; n <= bound; n += 1) {
    for (const calls of vectors([PRESS, NOISE], n)) {
      for (const pressed of [false, true]) {
        const allowed = !calls.includes(PRESS) || pressed;
        const world: TableWorld = { calls, flags: [["pressed", pressed]], index: worlds.length, allowed };
        worlds.push(world);
        for (const rs of vectors([RING, SILENT], n)) {
          const k = key(calls, rs);
          const entry = fails.get(k) ?? goals.map(() => -1);
          goals.forEach((goal, i) => {
            const ok = BELL_CHECKS[goal]?.(calls, pressed, rs) ?? true;
            if (allowed && !ok && entry[i] === -1) entry[i] = world.index;
          });
          fails.set(k, entry);
        }
      }
    }
  }
  return { calls: [PRESS, NOISE], responses: [RING, SILENT], goals, bound, worlds, fails };
}

/** The words a verdict is said in. A question that holds one of them shows the person what Lean said. */
export const VERDICT_WORDS: readonly RegExp[] = [/Lean:/, /forbidden by/, /allowed:/, /witness/i, /goal [0-9]/, /near miss/, /because/];

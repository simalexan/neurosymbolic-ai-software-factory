// Where the readings of one read-back are kept between the reader's answer and `record`:
// `<transient>/readings/<component>/goal-<N>.txt`. The folder lies outside `<transient>/readback/`,
// the only place the guard lets a reader read, so no later reader can open an earlier reading.
// Nothing here is a record: `record` reads a file and stores its text in readback.json.
import { lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { transientDir } from "../util/transient-dir.ts";
import type { Reading } from "./answer.ts";

/** `<transient>/readings/<component>`. */
export function readingsFolder(component: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  return join(transientDir(env), "readings", component);
}

export function readingFile(goal: number): string {
  return `goal-${goal}.txt`;
}

const READING_FILE = /^goal-[0-9]+\.txt$/;

function isRealFolder(path: string): boolean | null {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return null;
  }
}

/**
 * Writes one file per reading into `folder`, after removing every `goal-<N>.txt` an earlier save
 * left there, so that the folder never mixes two answers. Null when done, otherwise why not.
 */
export function writeReadings(folder: string, readings: readonly Reading[]): string | null {
  try {
    for (const path of [dirname(folder), folder]) {
      if (isRealFolder(path) === false) return `${path === folder ? "the readings folder" : "the readings folder of the transient directory"} is not a real folder (it may be a link); remove it and save again`;
    }
    mkdirSync(folder, { recursive: true });
    if (isRealFolder(dirname(folder)) !== true || isRealFolder(folder) !== true) return "the readings folder could not be made a real folder";
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!READING_FILE.test(entry.name)) continue;
      if (entry.isDirectory()) return `the readings folder holds a folder named ${JSON.stringify(entry.name)}; remove it and save again`;
      rmSync(join(folder, entry.name), { force: true });
    }
    for (const reading of readings) writeFileSync(join(folder, readingFile(reading.goal)), `${reading.text}\n`, { flag: "wx" });
  } catch {
    return "the readings could not be written to the transient directory";
  }
  return null;
}

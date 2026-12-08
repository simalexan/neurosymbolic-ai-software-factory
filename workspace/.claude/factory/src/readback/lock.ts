// One writer at a time per component. `record`, `resolve` and `breaker` each read readback.json,
// change it and write it back; two of them started together would each write a record that lacks
// the other's change. The loss that matters is a breaker finding: it would vanish after the tool
// said it was recorded, and nothing would block on it. So every command that writes a record
// holds this lock from its first read to its write.
import { closeSync, openSync, rmSync } from "node:fs";
import { join } from "node:path";

/** A dot-entry: the closed-world listing of a component skips it. */
export const LOCK_FILE = ".readback.lock";

const STEP_MS = 25;

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export type Locked<T> = { readonly held: true; readonly value: T } | { readonly held: false };

/**
 * Runs `body` while holding the component's lock, waiting up to `waitMs` for another command to
 * finish. `held: false` means the lock could not be taken and `body` did not run. A command that
 * was killed leaves the lock file behind; the message for `held: false` says so.
 */
export function withLock<T>(dir: string, body: () => T, waitMs = 10_000): Locked<T> {
  const path = join(dir, LOCK_FILE);
  let waited = 0;
  for (;;) {
    try {
      // "wx" creates the file or fails when it exists: the one step two processes cannot both win.
      closeSync(openSync(path, "wx"));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException | null)?.code !== "EEXIST" || waited >= waitMs) return { held: false };
      pause(STEP_MS);
      waited += STEP_MS;
    }
  }
  try {
    return { held: true, value: body() };
  } finally {
    rmSync(path, { force: true });
  }
}

export const LOCK_MESSAGE = `another read-back or freeze command is writing this component's records; if none is running, delete ${LOCK_FILE} in the component folder and run the command again`;

// Shared by the component, frozen and spec tests: temporary folders and the fixture components.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** tests/spec/fixtures: `bell` is the scouts' skeleton following the brief's grammar; `forms` holds every keyword-line placement. */
export const FIXTURES = resolve(import.meta.dirname, "..", "spec", "fixtures");

/** Runs `body` with a fresh folder and removes it afterwards, also when the body throws. */
export function withTempDir<T>(body: (dir: string) => T): T {
  // realpath: on a Mac the temp folder sits behind a symlink, and these tests are about symlinks.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "factory-component-")));
  try {
    return body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function writeFiles(dir: string, files: Readonly<Record<string, string>>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}

/** A copy of a fixture component at <root>/<name>, so a test can damage it. Returns the copy's folder. */
export function copyFixture(name: string, root: string): string {
  const target = join(root, name);
  cpSync(join(FIXTURES, name), target, { recursive: true });
  return target;
}

/** The manifest of the `bell` fixture as a plain object, for tests that change one field. */
export function bellManifest(): Record<string, unknown> {
  return {
    factory: 1,
    component: "bell",
    implementationType: "Spec.Handler",
    implementation: "Impl.handler",
    goals: [
      { id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" },
      { id: 2, statement: "Spec.Goal2", theorem: "Verdict.goal2" },
    ],
    top: { statement: "Spec.Goals", theorem: "Verdict.goals_hold" },
    bridge: { statement: "Spec.Bridge", theorem: "Bridge.holds" },
    frozen: ["Spec.lean", "factory.json", "goals.md", "world.md"],
    requireWrongVersionPerGoal: true,
  };
}

/** No problem line may span lines, or name the folder the test ran in when one is given. */
export function assertClearLines(problems: readonly string[], dir?: string): void {
  for (const problem of problems) {
    if (problem.includes("\n")) throw new Error(`a problem spans lines: ${JSON.stringify(problem)}`);
    if (dir !== undefined && problem.includes(dir)) throw new Error(`a problem holds an absolute path: ${problem}`);
  }
}

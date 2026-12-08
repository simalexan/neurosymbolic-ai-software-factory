// workspace/.claude/settings.local.json: the wiring of the two hooks, the transient directory and
// nothing else. The file must stay conservative: no default permission mode, no preferences.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { GUARDED_TOOLS } from "../../src/guard/request.ts";
import { DEFAULT_TRANSIENT_DIR, transientDir } from "../../src/util/transient-dir.ts";

const KIT = resolve(import.meta.dirname, "..", "..");
const SETTINGS = resolve(KIT, "..", "settings.local.json");

type Hook = { type?: unknown; command?: unknown; timeout?: unknown };
type Entry = { matcher?: unknown; hooks?: Hook[] };
type Settings = { env?: Record<string, unknown>; permissions?: Record<string, unknown>; hooks?: Record<string, Entry[]> };

function settings(): Settings {
  return JSON.parse(readFileSync(SETTINGS, "utf8")) as Settings;
}

function only(entries: Entry[] | undefined): { matcher: string; hook: Hook } {
  assert.equal(entries?.length, 1);
  const entry = entries?.[0];
  assert.equal(entry?.hooks?.length, 1);
  return { matcher: String(entry?.matcher), hook: entry?.hooks?.[0] ?? {} };
}

/** The bin a hook command starts: `node "$CLAUDE_PROJECT_DIR"/.claude/factory/bin/<name>.ts`, no arguments. */
function binOf(command: unknown): string {
  const match = /^node "\$CLAUDE_PROJECT_DIR"\/\.claude\/factory\/bin\/([a-z-]+\.ts)$/.exec(String(command));
  assert.ok(match !== null, `not the expected form: ${String(command)}`);
  return match[1] ?? "";
}

test("the file holds the hooks, the transient directory and its permissions, and nothing else", () => {
  const all = settings();
  assert.deepEqual(Object.keys(all).sort(), ["env", "hooks", "permissions"]);
  assert.deepEqual(all.env, { FACTORY_TRANSIENT_DIR: DEFAULT_TRANSIENT_DIR });
  assert.deepEqual(Object.keys(all.permissions ?? {}).sort(), ["additionalDirectories", "allow"]);
  assert.deepEqual(Object.keys(all.hooks ?? {}).sort(), ["PostToolUse", "PreToolUse"]);
  // What must never be here: it would change how a session behaves beyond the two hooks.
  const text = readFileSync(SETTINGS, "utf8");
  for (const banned of ["defaultMode", "bypassPermissions", "disableAllHooks", "outputStyle", "language", "\"deny\"", "\"ask\"", "model"]) {
    assert.ok(!text.includes(banned), `settings.local.json holds ${banned}`);
  }
});

test("the transient directory of the settings is the one every tool reads, and is the only extra directory", () => {
  const all = settings();
  const dir = transientDir({ FACTORY_TRANSIENT_DIR: String(all.env?.["FACTORY_TRANSIENT_DIR"]) });
  assert.equal(dir, "/tmp/lean-factory");
  assert.deepEqual(all.permissions?.["additionalDirectories"], [dir]);
  // In a permission rule an absolute path starts with two slashes.
  assert.deepEqual(all.permissions?.["allow"], [`Read(/${dir}/**)`, `Edit(/${dir}/**)`]);
});

test("the guard is wired before every tool it has a rule for, and the scan after every edit", () => {
  const all = settings();
  const guard = only(all.hooks?.["PreToolUse"]);
  assert.equal(guard.matcher, GUARDED_TOOLS.join("|"));
  assert.equal(guard.matcher, "Edit|MultiEdit|Write|NotebookEdit|Read|Grep|Glob|Bash");
  assert.equal(guard.hook.type, "command");
  assert.equal(binOf(guard.hook.command), "guard.ts");

  const scan = only(all.hooks?.["PostToolUse"]);
  assert.equal(scan.matcher, "Edit|MultiEdit|Write");
  assert.equal(scan.hook.type, "command");
  assert.equal(binOf(scan.hook.command), "scan-edited-file.ts");

  for (const { matcher, hook } of [guard, scan]) {
    // Only letters and `|`: Claude Code then reads the matcher as a list of exact tool names, not as a pattern.
    assert.match(matcher, /^[A-Za-z|]+$/);
    assert.ok(existsSync(resolve(KIT, "bin", binOf(hook.command))));
    assert.ok(typeof hook.timeout === "number" && hook.timeout >= 10 && hook.timeout <= 120);
    assert.deepEqual(Object.keys(hook).sort(), ["command", "timeout", "type"]);
  }
});

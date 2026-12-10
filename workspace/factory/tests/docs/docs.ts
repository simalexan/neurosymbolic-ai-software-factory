// The documents under test: the four agent definitions, the eight commands, the skills and the
// workspace's CLAUDE.md, read once. They are read from the workspace this file sits in, unless
// FACTORY_DOCS_ROOT names another folder that holds `.claude/agents`, `.claude/commands` and
// `.claude/skills`. That seam exists so that a planted fault can be put into a copy of the
// documents and the tests shown to reject it; the kit the documents are held to is always the
// real one.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compareCodeUnits } from "../../src/util/paths.ts";
import { AGENT_TOOLS } from "./doc-rules.ts";
import { WORKSPACE } from "./kit-facts.ts";

export const DOCS_ROOT = process.env["FACTORY_DOCS_ROOT"] ?? WORKSPACE;

/** The four agents of the builders' brief, section 16. */
export const AGENTS: readonly string[] = Object.keys(AGENT_TOOLS);
/** The eight commands of the builders' brief, section 16, in the order of the process. */
export const COMMANDS: readonly string[] = ["goals", "spec", "freeze", "prove", "understand", "connect", "report", "gate"];
/** The skills: the main session's reference, and the writer's know-how. Sorted. */
export const SKILLS: readonly string[] = ["factory-flow", "factory-lean", "factory-writing"];

/** The names of the `.md` files in a folder of the documents, or of the skill folders, sorted. */
export function namesIn(folder: "agents" | "commands" | "skills"): string[] {
  const entries = readdirSync(join(DOCS_ROOT, ".claude", folder), { withFileTypes: true });
  const names =
    folder === "skills"
      ? entries.filter((entry) => entry.isDirectory() && existsSync(join(DOCS_ROOT, ".claude", folder, entry.name, "SKILL.md"))).map((entry) => entry.name)
      : entries.filter((entry) => entry.name.endsWith(".md")).map((entry) => entry.name.slice(0, -".md".length));
  return names.sort(compareCodeUnits);
}

function read(folder: "agents" | "commands" | "skills", name: string): string {
  const path = folder === "skills" ? join(DOCS_ROOT, ".claude", folder, name, "SKILL.md") : join(DOCS_ROOT, ".claude", folder, `${name}.md`);
  return readFileSync(path, "utf8");
}

export const agents: ReadonlyMap<string, string> = new Map(AGENTS.map((name) => [name, read("agents", name)] as const));
export const commands: ReadonlyMap<string, string> = new Map(COMMANDS.map((name) => [name, read("commands", name)] as const));
export const skills: ReadonlyMap<string, string> = new Map(SKILLS.map((name) => [name, read("skills", name)] as const));
/** What every session started in the workspace reads. */
export const claudeMd: string = readFileSync(join(DOCS_ROOT, "CLAUDE.md"), "utf8");
/** All of them, under `agents/<name>`, `commands/<name>`, `skills/<name>` and `CLAUDE.md`. */
export const all: ReadonlyMap<string, string> = new Map([
  ...[...agents].map(([name, text]) => [`agents/${name}`, text] as const),
  ...[...commands].map(([name, text]) => [`commands/${name}`, text] as const),
  ...[...skills].map(([name, text]) => [`skills/${name}`, text] as const),
  ["CLAUDE.md", claudeMd] as const,
]);

export function agent(name: string): string {
  return agents.get(name) ?? "";
}

export function command(name: string): string {
  return commands.get(name) ?? "";
}

export function skill(name: string): string {
  return skills.get(name) ?? "";
}

function flat(value: string): string {
  return value.replace(/\s+/g, " ");
}

/** Whether the text holds the words, wherever its lines happen to wrap. */
export function holds(text: string, part: string): boolean {
  return flat(text).includes(flat(part));
}

/** Fails unless the document holds the words, wherever its lines happen to wrap. */
export function body(name: string, text: string, part: string): void {
  assert.ok(holds(text, part), `${name} does not hold: ${part}`);
}

// Rules the agent definitions and the commands must keep, as pure functions over their text.
// Each one answers a question a reader would otherwise take on trust: which make goals does this
// text name, which tools with which arguments, which files, which steps of the process.
//
// Nothing here knows what the kit holds. What a goal, a tool or a file must match is read from
// the kit itself in kit-facts.ts, so that a renamed goal fails a test and not a person.
//
// WHAT IS STILL A LIST. The tools of each agent come from section 16 of the builders' brief: no
// tool of the kit states them. The effort values and the frontmatter fields are the ones Claude
// Code documents (code.claude.com/docs/en/sub-agents and /skills, read on 2026-12-08).

export const AGENT_TOOLS: Readonly<Record<string, string>> = {
  "factory-writer": "Bash, Read, Edit, Write, Grep, Glob",
  "factory-reader": "Read",
  "factory-breaker": "Bash, Read, Write, Grep, Glob",
  "factory-gate": "Bash, Read",
};

export const EFFORTS: readonly string[] = ["low", "medium", "high", "xhigh", "max"];

/** The frontmatter fields of a subagent definition that Claude Code documents. */
export const AGENT_FIELDS: readonly string[] = [
  "name", "description", "tools", "disallowedTools", "model", "permissionMode", "maxTurns", "autoCompactWindow", "skills", "mcpServers", "hooks",
  "memory", "background", "omitClaudeMd", "effort", "isolation", "color", "initialPrompt",
];

/** The frontmatter fields of a skill that Claude Code documents. */
export const SKILL_FIELDS: readonly string[] = [
  "name", "description", "when_to_use", "argument-hint", "arguments", "disable-model-invocation", "user-invocable", "allowed-tools", "disallowed-tools",
  "model", "effort", "context", "agent", "background", "hooks", "paths", "shell", "metadata", "license", "compatibility",
];

/**
 * The keys of a frontmatter block and their values. A key with no value followed by lines
 * `  - item` is a YAML list; its value is the items joined by ", ". Null when there is no block,
 * or a line is neither `key: value`, `key:` nor a list item under such a key.
 */
export function frontmatter(text: string): Map<string, string> | null {
  const lines = text.split("\n");
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end === -1) return null;
  const out = new Map<string, string>();
  let list: { key: string; items: string[] } | null = null;
  for (const line of lines.slice(1, end)) {
    const item = /^ {2}- (\S.*)$/.exec(line);
    if (item !== null) {
      if (list === null) return null;
      list.items.push(item[1] ?? "");
      out.set(list.key, list.items.join(", "));
      continue;
    }
    const bare = /^([A-Za-z][A-Za-z_-]*):$/.exec(line);
    if (bare !== null) {
      list = { key: bare[1] ?? "", items: [] };
      out.set(list.key, "");
      continue;
    }
    list = null;
    const at = line.indexOf(": ");
    if (at <= 0) return null;
    out.set(line.slice(0, at), line.slice(at + 2));
  }
  return out;
}

/** A plain YAML scalar ends at ": " and at " #", so a description that holds either is cut short or refused. */
export function yamlProblem(value: string): string | null {
  if (value.includes(": ")) return 'holds ": "';
  if (value.includes(" #")) return 'holds " #"';
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(value)) return "starts with a YAML indicator";
  return null;
}

export type FencedBlock = { readonly language: string; readonly lines: readonly string[] };

/** The lines outside fenced blocks, and the fenced blocks with the word after their opening fence. */
function splitFences(text: string): { prose: string[]; blocks: FencedBlock[] } {
  const prose: string[] = [];
  const blocks: FencedBlock[] = [];
  let open: { language: string; lines: string[] } | null = null;
  for (const line of text.split("\n")) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith("```")) {
      if (open === null) open = { language: trimmed.slice(3).trim(), lines: [] };
      else {
        blocks.push(open);
        open = null;
      }
      continue;
    }
    if (open === null) prose.push(line);
    else open.lines.push(line);
  }
  return { prose, blocks };
}

export function fencedBlocks(text: string): FencedBlock[] {
  return splitFences(text).blocks;
}

/** Every piece of code in a document: each line of a fenced block and each inline span. */
export function codeSpans(text: string): string[] {
  const { prose, blocks } = splitFences(text);
  const spans = blocks.flatMap((block) => [...block.lines]);
  for (const line of prose) for (const match of line.matchAll(/`([^`]+)`/g)) spans.push(match[1] ?? "");
  return spans;
}

/** Lines outside fenced blocks whose backticks do not pair: an inline span broken over two lines. */
export function brokenSpans(text: string): string[] {
  return splitFences(text).prose.filter((line) => (line.match(/`/g) ?? []).length % 2 === 1);
}

export type MakeLine = { readonly goal: string; readonly variables: readonly string[] };

const MAKE_LINE = /(?:^|[\s:;&|(])make\s+([a-z][a-z0-9-]*)((?:\s+[A-Z_]+=(?:"[^"]*"|\S+))*)/g;

/** Every `make <goal> [VAR=value]...` in the code of a document, in the order written. */
export function makeLines(text: string): MakeLine[] {
  const out: MakeLine[] = [];
  for (const span of codeSpans(text)) {
    for (const match of span.matchAll(MAKE_LINE)) {
      out.push({ goal: match[1] ?? "", variables: (match[2] ?? "").trim().split(/\s+(?=[A-Z_]+=)/).filter((word) => word !== "") });
    }
  }
  return out;
}

export function makeGoals(text: string): string[] {
  return makeLines(text).map((line) => line.goal);
}

/** Every tool a document names by its file under bin/, with or without the folder in front. */
export function binNames(text: string): string[] {
  const out: string[] = [];
  for (const span of codeSpans(text)) {
    for (const match of span.matchAll(/bin\/([a-z][a-z0-9-]*)\.ts\b/g)) out.push(match[1] ?? "");
    for (const match of span.matchAll(/(?:^|\s)([a-z][a-z0-9-]*)\.ts(?=\s|$)/g)) out.push(match[1] ?? "");
  }
  return out;
}

const TOOL_LINE = /^\s*node \.claude\/factory\/bin\/([a-z][a-z0-9-]*)\.ts(?:\s+(.*))?$/;

export type ToolLine = { readonly bin: string; readonly args: string };

/** Every code line or span that is one call of a kit tool, `node .claude/factory/bin/<bin>.ts <arguments>`. A span with no argument is a mention, not a call. */
export function toolLines(text: string): ToolLine[] {
  const out: ToolLine[] = [];
  for (const span of codeSpans(text)) {
    const match = TOOL_LINE.exec(span);
    if (match !== null && (match[2] ?? "").trim() !== "") out.push({ bin: match[1] ?? "", args: (match[2] ?? "").trim() });
  }
  return out;
}

export function unknown(found: readonly string[], allowed: readonly string[]): string[] {
  return [...new Set(found.filter((name) => !allowed.includes(name)))].sort();
}

/** `text` with every `<placeholder>` that `values` knows replaced. What is left over is for the caller to refuse. */
export function fill(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/<([^<>]+)>/g, (whole, name: string) => (Object.hasOwn(values, name) ? (values[name] ?? whole) : whole));
}

export function unfilled(text: string): string[] {
  return [...text.matchAll(/<[^<>]+>/g)].map((match) => match[0]);
}

/** The words of a command line as a shell would pass them: split at spaces, with double quotes holding a word together. */
export function words(command: string): string[] {
  const out: string[] = [];
  for (const match of command.matchAll(/(?:[^\s"]+|"[^"]*")+/g)) out.push(match[0].replace(/"/g, ""));
  return out;
}

// A bare extension such as `.lean` names a kind of file, not a file.
const FILE_LIKE = /[A-Za-z0-9>*_-]\.(?:md|json|lean|ts|toml|sha256|yml|txt)$/;

/** Tokens of the code in a document that look like file names, without surrounding punctuation. */
export function fileTokens(text: string): string[] {
  const out: string[] = [];
  for (const span of codeSpans(text)) {
    for (const raw of span.split(/\s+/)) {
      const token = raw.replace(/^[("'[{]+/, "").replace(/[)"'\]},;:.…]+$/, "");
      if (FILE_LIKE.test(token) || token === "lean-toolchain") out.push(token);
    }
  }
  return out;
}

/** The steps a command says it covers: [] for "none", null when the marker line is missing or malformed. */
export function stepsOf(text: string): number[] | null {
  const match = /^\*\*Steps of `FACTORY\.md`: ([^*]+)\.\*\*/m.exec(text);
  if (match === null) return null;
  const body = (match[1] ?? "").trim();
  if (body === "none") return [];
  const parts = body.split(", ");
  if (!parts.every((part) => /^(?:0|[1-9][0-9]?)$/.test(part))) return null;
  return parts.map(Number);
}

/** Every way the commands fail to cover steps first..last exactly once. */
export function coverageProblems(steps: ReadonlyMap<string, number[] | null>, first: number, last: number): string[] {
  const problems: string[] = [];
  const owner = new Map<number, string>();
  for (const [command, list] of steps) {
    if (list === null) {
      problems.push(`${command}: no line "**Steps of \`FACTORY.md\`: ...**"`);
      continue;
    }
    for (const step of list) {
      const earlier = owner.get(step);
      if (earlier !== undefined) problems.push(`step ${step} is covered by ${earlier} and by ${command}`);
      else owner.set(step, command);
      if (step < first || step > last) problems.push(`${command}: step ${step} does not exist`);
    }
  }
  for (let step = first; step <= last; step += 1) if (!owner.has(step)) problems.push(`step ${step} is covered by no command`);
  return problems;
}

/** The cells of one table row. A `|` inside a code span belongs to the span, not to the table. */
function cellsOf(row: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let inCode = false;
  for (const char of row) {
    if (char === "`") inCode = !inCode;
    if (char === "|" && !inCode) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

/** The cells of every table row, in file order. A divider row (`| :-- |`) is left out. */
export function tableRows(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of splitFences(text).prose) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) continue;
    const cells = cellsOf(trimmed.slice(1, -1));
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    rows.push(cells);
  }
  return rows;
}

/** The ids in the first cell of each table row whose first cell is one code span, in file order. */
export function tableRowIds(text: string): string[] {
  const out: string[] = [];
  for (const cells of tableRows(text)) {
    const match = /^`([^`]+)`$/.exec(cells[0] ?? "");
    if (match !== null) out.push(match[1] ?? "");
  }
  return out;
}

/** The code spans of one table cell. */
export function spansOf(cell: string): string[] {
  return [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? "");
}

/** The lines from the heading `heading` up to the next heading of the same or a higher level; "" when there is no such heading. */
export function sectionOf(text: string, heading: string): string {
  const lines = text.split("\n");
  const start = lines.indexOf(heading);
  if (start === -1) return "";
  const level = (/^#+/.exec(heading)?.[0] ?? "#").length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => {
    const marks = /^(#+) /.exec(line)?.[1];
    return marks !== undefined && marks.length <= level;
  });
  return [heading, ...(end === -1 ? rest : rest.slice(0, end))].join("\n");
}

/** The word a tool's line opens with when that word is written in capitals: `VERDICT`, `READ-BACK`, `NOT`. */
function capitalWord(line: string): string | null {
  return /^([A-Z][A-Z-]{2,})(?=$|[ :])/.exec(line)?.[1] ?? null;
}

/**
 * Code spans that open like a line of a tool and are not one. `known` holds lines of the tools,
 * or the fixed start of one. A span is taken for a tool's line when it opens with the capital
 * word one of them opens with; it must then agree with one of them as far as both go, read up
 * to its first placeholder or ellipsis. A span that opens with another word is not looked at.
 */
export function misquoted(text: string, known: readonly string[]): string[] {
  const starts = known.map((line) => line.trimEnd());
  const openers = new Set(starts.map(capitalWord).filter((word) => word !== null));
  const problems: string[] = [];
  for (const span of codeSpans(text).map((entry) => entry.trim())) {
    const word = capitalWord(span);
    if (word === null || !openers.has(word)) continue;
    const stem = (span.split(/<|…|\(…/)[0] ?? "").trimEnd();
    if (!starts.some((line) => stem.startsWith(line) || line.startsWith(stem))) problems.push(span);
  }
  return [...new Set(problems)];
}

/** Whether `block` stands in `source` as consecutive lines, each compared without the white space around it. */
export function isRunOfLines(block: readonly string[], source: string): boolean {
  const wanted = block.map((line) => line.trim());
  const have = source.split("\n").map((line) => line.trim());
  if (wanted.length === 0) return false;
  for (let at = 0; at + wanted.length <= have.length; at += 1) {
    if (wanted.every((line, index) => line === have[at + index])) return true;
  }
  return false;
}

// The main session: `rows.ts generate`, `ask` and `check` run with no prompt. None of them records
// the person's word: `generate` adds unanswered rows and takes every verdict out of the record,
// `ask` writes nothing and prints the questions only, and `check` decides nothing until every row
// is answered. They are the main session's steps in /spec, and asking the person before each would
// teach the person to say yes without reading.
//
// CLAIM. The rule answers `allow` only when the whole command is one program with plain words,
//   node .claude/factory/bin/rows.ts generate|ask|check <component> [--bound <n>] [--per-goal <k>] [--keep]
// started in the workspace root, with no `--components-dir`. No quote, variable, substitution,
// pattern, redirection, pipe or second command fits a plain word, so nothing rides along. It comes
// after every rule that can refuse a command.
//
// WHAT AN ALLOWED COMMAND CAN DO. Run the component's compiled Spec and Check in a scratch tree
// (the scan comes first, as for `make build`), and write rows.json, which only rows.ts writes.
import { isComponentName } from "../../component/workspace.ts";
import { isFactoryAgent } from "../request.ts";
import { allow } from "../rulings.ts";
import { ROWS_SESSION } from "../shell/runs.ts";
import type { Rule } from "../types.ts";
import { runsAtWorkspaceRoot } from "../workspace-root.ts";

const SCRIPT = ".claude/factory/bin/rows.ts";
const OPTIONS: Readonly<Record<string, RegExp>> = { "--bound": /^[1-8]$/, "--per-goal": /^[1-9][0-9]?$/ };

/** True when the whole command is `node .claude/factory/bin/rows.ts generate|ask|check <component>` with plain options only. */
export function isSessionRowsCommand(command: string): boolean {
  // Spaces and tabs only: a line break is not a plain word, so a second line cannot hide behind the first.
  const words = command.replace(/^[ \t]+|[ \t]+$/g, "").split(/[ \t]+/);
  if (words[0] !== "node" || words[1] !== SCRIPT || !ROWS_SESSION.has(words[2] ?? "") || !isComponentName(words[3] ?? "")) return false;
  const rest = words.slice(4);
  const seen = new Set<string>();
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i] ?? "";
    if (seen.has(word)) return false;
    seen.add(word);
    if (word === "--keep") continue;
    const pattern = OPTIONS[word];
    if (pattern === undefined || !pattern.test(rest[i + 1] ?? "")) return false;
    i += 1;
  }
  return true;
}

export const sessionRunsRows: Rule = {
  id: "session-runs-rows",
  about: "main session: `rows.ts generate`, `ask` and `check` in their plain form, run from the workspace root, are allowed with no prompt",
  decide: (request, world) => {
    if (isFactoryAgent(request.role) || request.role === "other-agent" || request.kind !== "bash") return null;
    const command = request.input["command"];
    if (typeof command !== "string" || !isSessionRowsCommand(command) || !runsAtWorkspaceRoot(request, world)) return null;
    return allow("The main session generates, asks or checks behaviour rows; none of the three records the person's word.");
  },
};

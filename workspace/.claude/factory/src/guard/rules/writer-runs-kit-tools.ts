// factory-writer: the goals and tools its work consists of are allowed, so a writer that runs in
// the background, where nobody can answer a permission prompt, is not stopped at each of them.
//
// CLAIM. The rule answers `allow` only when the whole command is one program with plain words:
//   make build|evidence|check-spec COMPONENT=<name>
//   make factory-proof-gate|factory-evidence-gate|factory-connect-gate COMPONENT=<name> [PARANOID=1]
//   node .claude/factory/bin/<ask|evidence|scan|check-spec|lakefile|connect|trust-list|probe>.ts <words>
// started in the workspace root. No quote, variable, substitution, pattern, redirection, pipe or
// second command fits a plain word, so nothing rides along. It is the last rule: every rule that
// can refuse a command has been asked before it.
//
// WHAT AN ALLOWED COMMAND CAN DO. The goals run the workspace's makefile, which no factory agent
// can write. The tools write only generated files of a component (Certs/, evidence.json,
// Table.lean, Observed.lean, lakefile.toml). The connect gate and `connect.ts observed` run no
// production code; the harness that does, observe.ts, is not on the list and is refused to every
// agent by agent-runs-production. ask.ts and evidence.ts load the component's tools/model.ts, which
// the writer wrote: allowing them runs the writer's own TypeScript without a prompt. probe.ts runs
// the writer's own compiled Lean (Impl, Check, Wrong) in a scratch tree, after the scan, and
// writes nothing in the component. That is the decision taken with this allowance, and it gives
// the writer nothing it could not do by running a script of its own once a person had approved that.
import { isComponentName } from "../../component/workspace.ts";
import { everyInside, anyInside, pathForms } from "../path-forms.ts";
import { allow } from "../rulings.ts";
import type { Rule, World } from "../types.ts";
import { runsAtWorkspaceRoot } from "../workspace-root.ts";

const COMPONENT_GOALS = new Set(["build", "evidence", "check-spec"]);
const GATE_GOALS = new Set(["factory-proof-gate", "factory-evidence-gate", "factory-connect-gate"]);
const TOOLS = new Set(["ask", "evidence", "scan", "check-spec", "lakefile", "connect", "trust-list", "probe"]);
const BIN_FOLDER = ".claude/factory/bin/";
/** Letters, digits and the few marks a path, a flag or a number needs. Nothing the shell reads as its own. */
const PLAIN_WORD = /^[A-Za-z0-9_@%+=:,.\/-]+$/;
const COMPONENTS_DIR = "--components-dir";

function isGoal(words: readonly string[]): boolean {
  const goal = words[1] ?? "";
  const rest = words.slice(2);
  const components = rest.filter((word) => word.startsWith("COMPONENT="));
  if (components.length !== 1 || !isComponentName((components[0] ?? "").slice("COMPONENT=".length))) return false;
  if (COMPONENT_GOALS.has(goal)) return rest.length === 1;
  if (!GATE_GOALS.has(goal)) return false;
  const paranoid = rest.filter((word) => word === "PARANOID=1");
  return paranoid.length <= 1 && components.length + paranoid.length === rest.length;
}

/** `--components-dir` may only name, in full, a folder inside the transient directory that is not the reader's. */
function staysInScratch(args: readonly string[], world: World): boolean {
  const given = args.flatMap((word, index) => (word === COMPONENTS_DIR ? [args[index + 1] ?? ""] : []));
  if (given.length === 0) return !args.some((word) => word.startsWith(`${COMPONENTS_DIR}=`));
  const folder = given[0] ?? "";
  if (given.length !== 1 || !folder.startsWith("/")) return false;
  const forms = pathForms("/", folder);
  return everyInside(forms, pathForms("/", world.transient)) && !anyInside(forms, pathForms("/", world.readback));
}

function isTool(words: readonly string[], world: World): boolean {
  const script = words[1] ?? "";
  if (!script.startsWith(BIN_FOLDER) || !script.endsWith(".ts")) return false;
  if (!TOOLS.has(script.slice(BIN_FOLDER.length, -".ts".length))) return false;
  return staysInScratch(words.slice(2), world);
}

/** True when the whole command is one of the writer's goals or tools in its plain form. Says nothing about where it runs. */
export function isWriterTool(command: string, world: World): boolean {
  // Spaces and tabs only: a line break is not a plain word, so a second line cannot hide behind the first.
  const words = command.replace(/^[ \t]+|[ \t]+$/g, "").split(/[ \t]+/);
  if (words.some((word) => !PLAIN_WORD.test(word))) return false;
  if (words[0] === "make") return isGoal(words);
  return words[0] === "node" && isTool(words, world);
}

export const writerRunsKitTools: Rule = {
  id: "writer-runs-kit-tools",
  about: "factory-writer: Bash is allowed for the build, evidence, check-spec and three gate goals and for eight of the kit's tools, in their plain form, run from the workspace root",
  decide: (request, world) => {
    if (request.role !== "factory-writer" || request.kind !== "bash") return null;
    const command = request.input["command"];
    if (typeof command !== "string" || !isWriterTool(command, world) || !runsAtWorkspaceRoot(request, world)) return null;
    return allow("The writer runs one of its own goals or tools.");
  },
};

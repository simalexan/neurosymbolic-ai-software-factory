// The ordered rule list.
//
// EXACT, for the input Claude Code reports: the rules over Edit, Write, Read, Grep and Glob. They
// rest on path-forms.ts (every way a path can be read), protected-paths.ts (what is frozen, what is
// a record), tool-paths.ts and kit-ground.ts, and on nothing else.
// BEST EFFORT: the rules over Bash. They read the text of a command (shell/) and know nothing of
// what a program started by it goes on to do.
// NOT SEEN: tools the hook is not wired to (MCP tools among them), and any change made outside
// Claude Code. The gate's hash check sees a changed goal however it was changed.
//
// The first rule that answers decides, so the order is part of the meaning:
// - the two roles that live on a whitelist (reader, gate) come first, so nothing later can widen them;
// - the rules for everyone (frozen files, records, the observed step's tool outputs) come before a
//   role's own allowance, so the
//   breaker's scratch folder cannot be a way to a frozen file;
// - the shell rules that name a reason (freeze, production, records, rows, frozen writes) come before the refusal
//   of a command an agent sent that the guard cannot read;
// - the rule for the agents' no-write ground comes after them: it reads where a relative path
//   lands, and only means something once the command was read in full;
// - the two allowances come last of all, the main session's for the rows it runs and the writer's,
//   so no rule that can refuse a command is skipped by either.
import { agentFreeze } from "./rules/agent-freeze.ts";
import { agentKitFiles } from "./rules/agent-kit-files.ts";
import { agentRecordsNothing } from "./rules/agent-records-nothing.ts";
import { agentRunsNoRows } from "./rules/agent-runs-no-rows.ts";
import { agentRunsProduction } from "./rules/agent-runs-production.ts";
import { agentShellWritesKit } from "./rules/agent-shell-writes-kit.ts";
import { agentUnreadableCall } from "./rules/agent-unreadable-call.ts";
import { agentUnreadableCommand } from "./rules/agent-unreadable-command.ts";
import { breakerWritesScratch } from "./rules/breaker-writes-scratch.ts";
import { frozenFile } from "./rules/frozen-file.ts";
import { gateRunsGateGoals } from "./rules/gate-runs-gate-goals.ts";
import { gateWritesNothing } from "./rules/gate-writes-nothing.ts";
import { outputFile } from "./rules/output-file.ts";
import { personConfirmsFreeze } from "./rules/person-confirms-freeze.ts";
import { personConfirmsProduction } from "./rules/person-confirms-production.ts";
import { personConfirmsResolve } from "./rules/person-confirms-resolve.ts";
import { personConfirmsRows } from "./rules/person-confirms-rows.ts";
import { readerReadsTheBundle } from "./rules/reader-reads-the-bundle.ts";
import { readerRunsNothing } from "./rules/reader-runs-nothing.ts";
import { recordFile } from "./rules/record-file.ts";
import { sessionRunsRows } from "./rules/session-runs-rows.ts";
import { shellWritesFrozen } from "./rules/shell-writes-frozen.ts";
import { writerRunsKitTools } from "./rules/writer-runs-kit-tools.ts";
import type { Rule } from "./types.ts";

export const RULES: readonly Rule[] = [
  readerRunsNothing,
  readerReadsTheBundle,
  gateWritesNothing,
  gateRunsGateGoals,
  frozenFile,
  recordFile,
  outputFile,
  agentKitFiles,
  breakerWritesScratch,
  agentUnreadableCall,
  agentFreeze,
  agentRunsProduction,
  personConfirmsFreeze,
  personConfirmsResolve,
  personConfirmsRows,
  personConfirmsProduction,
  agentRecordsNothing,
  agentRunsNoRows,
  shellWritesFrozen,
  agentUnreadableCommand,
  agentShellWritesKit,
  sessionRunsRows,
  writerRunsKitTools,
];

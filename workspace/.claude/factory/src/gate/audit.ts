// The `audit` check: builds the auditor from the kit's sources in the tree, runs it over the
// compiled modules, and turns what it printed into check lines.
//
// The lines, in order: `audit` (did the auditor run by its protocol), then one line per auditor
// line under the auditor's own id (`request`, `load`, `obligation:<id>` or `obligation-absent:<id>`,
// `spec:<constant>`, `conjunction`, `doc:<constant>`, `imports`, `closed-world`, `replay`, `flags`,
// `tables`). `audit` is ok when the run fits the protocol, also when some line failed: the failing
// line is then the first failing check, which is the one to read.
//
// The lines, with the request's lists: `request`, `load`, the obligations, `spec:<constant>`,
// `declared:<constant>` (evidence gate: every constant model.json names, held to module Model),
// `conjunction`, `doc:<constant>`, `imports`, `closed-world`, `replay`, `flags`, `tables`.
//
// The gate holds two kinds of line to more than the auditor's line says, and fails them when they
// do not meet it: a `doc:` line to the keyword line of Spec.lean (holdDocs), and an `obligation:`
// line whose statement names a kit constant to the compiled kit (holdKitStatements). The second
// repeats, from what Lake compiled, a check the auditor makes itself; audit-lines.ts says why it stays.
// It adds words to one kind of failing line and changes no line's outcome: an `obligation:` line
// whose statement differs from the expected one only in characters outside ASCII names them by
// code point (noteLookAlikes), since such characters can print alike.
import { runTool } from "../util/run-tool.ts";
import type { Check } from "../types.ts";
import { holdDocs, holdKitStatements, noteLookAlikes, readAudit, type AuditExit } from "./audit-lines.ts";
import { expectedLines, renderRequest, type AuditRequest } from "./audit-request.ts";
import { auditorBinary, buildAuditor, writeAuditorSources } from "./build.ts";
import type { Scrub } from "./detail.ts";
import type { Hermetic } from "./hermetic.ts";
import type { KitRead } from "./kit-files.ts";
import { KIT_MODULE_PREFIX, KIT_STATEMENTS_MODULE, TIMEOUT_MS } from "./pins.ts";
import { compiledDir, writeInto, type Tree } from "./tree.ts";

export const REQUEST_FILE = "request.json";

/**
 * Runs the audit. The auditor is the native program, started with two variables and nothing
 * else: where the toolchain is, and where the compiled component and kit modules are. It reads
 * those modules as data; nothing on its search path is code to it.
 * `kitCompiled` are the kit modules the build compiled.
 */
export function runAudit(
  tree: Tree,
  hermetic: Hermetic,
  sysroot: string,
  kit: KitRead,
  kitCompiled: readonly string[],
  request: AuditRequest,
  docs: ReadonlyMap<string, readonly string[]>,
  scrub: Scrub,
): Check[] {
  writeAuditorSources(tree, kit);
  const notBuilt = buildAuditor(tree, hermetic, scrub);
  if (notBuilt !== null) return [{ id: "audit", ok: false, detail: notBuilt }];

  writeInto(tree.root, REQUEST_FILE, renderRequest(request));
  const result = runTool(auditorBinary(tree), [REQUEST_FILE], {
    cwd: tree.root,
    timeoutMs: TIMEOUT_MS.audit,
    env: { LEAN_SYSROOT: sysroot, LEAN_PATH: [compiledDir(tree.component), compiledDir(tree.library)].join(":"), LC_ALL: "C", TZ: "UTC" },
  });
  const exit: AuditExit =
    result.kind === "exited"
      ? { kind: "exited", status: result.status }
      : { kind: "stopped", how: result.kind === "timeout" ? "did not finish in the time allowed" : result.kind === "signal" ? `was stopped by ${result.signal}` : `could not be started (${result.code})` };
  const reading = readAudit(expectedLines(request), exit, result.kind === "spawn-error" ? "" : result.stdout);
  const clean = (line: Check): Check => ({ id: line.id, ok: line.ok, detail: scrub(line.detail) });
  if (!reading.usable) return [{ id: "audit", ok: false, detail: scrub(reading.problem) }, ...reading.lines.map(clean)];
  const held = noteLookAlikes(holdKitStatements(holdDocs(reading.lines, docs), request.obligations, kitCompiled, KIT_MODULE_PREFIX, KIT_STATEMENTS_MODULE));
  return [{ id: "audit", ok: true, detail: reading.summary }, ...held.map(clean)];
}

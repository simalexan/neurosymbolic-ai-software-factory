// Checks or writes a component's lakefile.toml: the one generated text, listing every Lean module
// the folder holds. The gate never trusts this file; it writes its own copy into its build tree.
// Usage: node .claude/factory/bin/lakefile.ts <component> --check|--write [--components-dir <dir>]
// Exit:  0 the file is the generated text and the folder holds nothing it may not;
//        1 the file differs or is missing (--check), or the folder holds something not allowed;
//        2 usage, or no such component.
import { lstatSync } from "node:fs";
import { listComponentFiles } from "../src/component/files.ts";
import { checkLakefile, writeLakefile } from "../src/component/lakefile.ts";
import { componentModules } from "../src/component/modules.ts";
import { componentDir, isComponentName } from "../src/component/workspace.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: lakefile.ts <component> --check|--write [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

type Request = { component: string; mode: "check" | "write"; componentsDir: string | undefined };

export function parseArgs(argv: readonly string[]): Request | null {
  let component: string | undefined;
  let mode: "check" | "write" | undefined;
  let componentsDir: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--check" || arg === "--write") {
      if (mode !== undefined) return null;
      mode = arg === "--check" ? "check" : "write";
    } else if (arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || componentsDir !== undefined) return null;
      componentsDir = value;
      i += 1;
    } else if (arg.startsWith("-") || component !== undefined) {
      return null;
    } else {
      component = arg;
    }
  }
  return component === undefined || mode === undefined ? null : { component, mode, componentsDir };
}

export function run(argv: readonly string[]): Outcome {
  const request = parseArgs(argv);
  if (request === null) return { code: 2, stdout: "", stderr: USAGE };
  const { component, mode } = request;
  if (!isComponentName(component)) return { code: 2, stdout: "", stderr: `lakefile: not a component name: ${JSON.stringify(component)}\n` };
  const dir = componentDir(component, request.componentsDir);
  let isFolder = false;
  try {
    isFolder = lstatSync(dir).isDirectory();
  } catch {
    isFolder = false;
  }
  if (!isFolder) return { code: 2, stdout: "", stderr: `lakefile: no such component: ${component}\n` };

  // The lakefile depends on the modules present, not on what is frozen, so no manifest is needed.
  const { files, problems } = listComponentFiles(dir, { frozen: [] });
  const count = componentModules(files, "evidence").length;
  const lines: string[] = [];
  let failed = problems.length > 0;

  if (mode === "check") {
    const check = checkLakefile(dir, component, files);
    if (check.ok) lines.push(`ok lakefile ${component}/${check.detail} (${count} modules)`);
    else {
      failed = true;
      lines.push(`FAIL lakefile ${component}/${check.detail}; to fix it run: node .claude/factory/bin/lakefile.ts ${component} --write`);
    }
  } else {
    const written = writeLakefile(dir, component, files);
    if (written.ok) lines.push(`ok lakefile ${component}: ${written.detail} (${count} modules)`);
    else {
      failed = true;
      lines.push(`FAIL lakefile ${component}/${written.detail}`);
    }
  }
  for (const problem of problems) lines.push(`FAIL layout ${problem}`);
  return { code: failed ? 1 : 0, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}

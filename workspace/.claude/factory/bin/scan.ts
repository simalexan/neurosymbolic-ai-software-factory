// The scan from the command line: banned constructs in Lean files, by file class.
// Usage: node .claude/factory/bin/scan.ts [--class frozen|written|generated|auto] <file>...
//   auto (the default) takes the class from the file's place in a component:
//   Spec.lean is frozen, Certs/*.lean are generated, the rest (Table.lean too) is written.
// Prints `<path>:<line>:<column> <rule> <message>` per finding.
// Exit: 0 no finding; 1 at least one finding; 2 usage error or a file that could not be read.
//
// The scan is the first, cheapest layer. A verdict rests on the audit and the kernel re-check.
import { readFileSync } from "node:fs";
import { classOfComponentFile } from "../src/scan/file-class.ts";
import { scanLean } from "../src/scan/scan-lean.ts";
import type { FileClass, ScanFinding } from "../src/scan/scan-lean.ts";

export type ScanArgs = { readonly fileClass: FileClass | "auto"; readonly files: readonly string[] };

const USAGE = "usage: scan.ts [--class frozen|written|generated|auto] <file>...\n";

export function parseArgs(argv: readonly string[]): ScanArgs | null {
  let fileClass: FileClass | "auto" = "auto";
  const files: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg === "--class") {
      const value = argv[i + 1];
      if (value !== "frozen" && value !== "written" && value !== "generated" && value !== "auto") return null;
      fileClass = value;
      i += 1;
    } else if (arg.startsWith("--")) {
      return null;
    } else {
      files.push(arg);
    }
  }
  return files.length === 0 ? null : { fileClass, files };
}

export function formatFinding(path: string, finding: ScanFinding): string {
  return `${path.replaceAll("\\", "/")}:${finding.line}:${finding.column} ${finding.rule} ${finding.message}`;
}

/** The file's text, or null when it cannot be read or is not UTF-8 (Lean reads neither). */
export function readSource(path: string): string | null {
  try {
    const bytes = readFileSync(path);
    const text = bytes.toString("utf8");
    return Buffer.from(text, "utf8").equals(bytes) ? text : null;
  } catch {
    return null;
  }
}

export function main(argv: readonly string[]): number {
  const args = parseArgs(argv);
  if (args === null) {
    process.stderr.write(USAGE);
    return 2;
  }
  let found = false;
  let unreadable = false;
  for (const file of args.files) {
    const source = readSource(file);
    if (source === null) {
      process.stderr.write(`scan: cannot read ${file.replaceAll("\\", "/")} as UTF-8 text\n`);
      unreadable = true;
      continue;
    }
    const fileClass = args.fileClass === "auto" ? classOfComponentFile(file) : args.fileClass;
    for (const finding of scanLean(source, fileClass)) {
      process.stdout.write(`${formatFinding(file, finding)}\n`);
      found = true;
    }
  }
  return unreadable ? 2 : found ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}

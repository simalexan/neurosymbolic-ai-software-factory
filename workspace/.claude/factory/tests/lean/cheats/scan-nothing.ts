// Test-only stand-in for src/scan/scan-lean.ts: a scan that finds nothing. See no-scan.ts.
export type FileClass = "frozen" | "written" | "generated";
export type ScanFinding = { rule: string; line: number; column: number; text: string; message: string };

export function scanLean(_source: string, _fileClass: FileClass): ScanFinding[] {
  return [];
}

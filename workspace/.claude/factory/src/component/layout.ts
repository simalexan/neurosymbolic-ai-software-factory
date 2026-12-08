// The gate's `layout` check in one call: the closed world of the folder, and a lakefile.toml that
// is byte-identical to the generated text.
import type { Manifest } from "../types.ts";
import { listComponentFiles, type ComponentFile } from "./files.ts";
import { checkLakefile } from "./lakefile.ts";
import { isComponentName } from "./workspace.ts";

export type LayoutCheck = { ok: boolean; detail: string; problems: string[]; files: ComponentFile[] };

export function checkLayout(dir: string, manifest: Pick<Manifest, "component" | "frozen">): LayoutCheck {
  const { files, problems } = listComponentFiles(dir, manifest);
  if (!isComponentName(manifest.component)) {
    problems.push("the lakefile cannot be checked: the manifest's component is not a component name");
  } else {
    const lakefile = checkLakefile(dir, manifest.component, files);
    if (!lakefile.ok) problems.push(lakefile.detail);
  }
  const ok = problems.length === 0;
  const first = problems[0] ?? "";
  const detail = ok ? `${files.length} files, all allowed; lakefile.toml is the generated text` : problems.length === 1 ? first : `${problems.length} problems; first: ${first}`;
  return { ok, detail, problems, files };
}

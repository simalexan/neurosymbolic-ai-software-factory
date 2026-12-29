// The gate's temporary tree. One per run, made fresh, removed afterwards unless --keep.
//
//   <root>/ws/lean-toolchain                 written by the gate
//   <root>/ws/factory/lean/          the certificate library's sources, from memory
//   <root>/ws/factory/audit/         the auditor's sources, from memory, written once the component is compiled
//   <root>/ws/components/<name>/             the Lean modules this gate compiles, and the lakefile the gate generates
//   <root>/snapshot/<name>/                  every component file the gate read, for the text checks
//   <root>/helper/                           the gate's exporter, from memory, written just before it runs, and on x86-64 Linux the
//                                            copy of Doppio that runs (paranoid level); each is written once per tree
//   <root>/home/  <root>/lake-cache/         empty; HOME and LAKE_CACHE_DIR of every child process
//   <root>/request.json  <root>/inputs.sha256  <root>/export.ndjson
//
// `ws` reproduces the workspace's relative layout, so the generated lakefile's path to the kit
// library (../../factory/lean) means in the tree what it means in the workspace.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Hermetic } from "./hermetic.ts";
import { KIT_AUDIT_DIR, KIT_LABEL, KIT_LIBRARY_DIR } from "./kit-files.ts";

export type Tree = {
  readonly root: string;
  readonly ws: string;
  /** <root>/ws/components/<name>: the Lake package the gate builds. */
  readonly component: string;
  /** <root>/snapshot/<name>: the folder name is the component's, because the manifest reader compares the two. */
  readonly snapshot: string;
  readonly library: string;
  readonly auditor: string;
  readonly helper: string;
  readonly home: string;
  readonly lakeCache: string;
};

/** Where Lake puts the compiled modules of a package. */
export function compiledDir(packageDir: string): string {
  return join(packageDir, ".lake", "build", "lib", "lean");
}

/** Throws when the folder cannot be made; the caller reports "could not run". */
export function createTree(transientRoot: string, component: string): Tree {
  const parent = join(transientRoot, "build");
  mkdirSync(parent, { recursive: true });
  // The real path: /tmp is a symlink on macOS, and the auditor compares real paths.
  const root = realpathSync(mkdtempSync(join(parent, "gate-")));
  const ws = join(root, "ws");
  const tree: Tree = {
    root,
    ws,
    component: join(ws, "components", component),
    snapshot: join(root, "snapshot", component),
    library: join(ws, KIT_LABEL, KIT_LIBRARY_DIR),
    auditor: join(ws, KIT_LABEL, KIT_AUDIT_DIR),
    helper: join(root, "helper"),
    home: join(root, "home"),
    lakeCache: join(root, "lake-cache"),
  };
  for (const dir of [tree.component, tree.snapshot, tree.library, tree.auditor, tree.helper, tree.home, tree.lakeCache]) mkdirSync(dir, { recursive: true });
  return tree;
}

export function removeTree(tree: Tree): void {
  rmSync(tree.root, { recursive: true, force: true });
}

/** Writes one file below `dir` from bytes held in memory, creating its folders. Fails if the file is already there. */
export function writeInto(dir: string, path: string, bytes: Uint8Array | string): void {
  const target = join(dir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: "wx" });
}

export function hermeticOf(tree: Tree, elanHome: string): Hermetic {
  return { elanHome, home: tree.home, lakeCache: tree.lakeCache };
}

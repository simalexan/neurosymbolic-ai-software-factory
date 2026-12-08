// A throw-away tree with the factory's layout, and Lake run in it the hermetic way the lake scout
// verified: nothing inherited from the environment, an empty home, a fresh cache folder with the
// artifact cache off, the toolchain named explicitly. Lake never runs inside the workspace here.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { listFiles } from "../../../src/util/paths.ts";
import { runTool, type ToolResult } from "../../../src/util/run-tool.ts";

export const TOOLCHAIN = "leanprover/lean4:v4.36.0";
const ELAN_HOME = process.env["ELAN_HOME"] ?? join(homedir(), ".elan");

export type Tree = {
  /** Holds lean-toolchain, .claude/factory/lean (a stand-in kit library) and components/. */
  readonly root: string;
  readonly kit: string;
  component(name: string): string;
};

/** The stand-in for the kit: package `factory`, library `Factory`, two lines of Lean. */
const KIT_FILES: Readonly<Record<string, string>> = {
  "lakefile.toml": 'name = "factory"\ndefaultTargets = ["Factory"]\n\n[[lean_lib]]\nname = "Factory"\n',
  "Factory.lean": "import Factory.Basic\n",
  "Factory/Basic.lean": "def Factory.two : Nat := 2\n",
};

export function write(dir: string, files: Readonly<Record<string, string>>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}

export function withTree<T>(body: (tree: Tree) => T): T {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-lake-")));
  try {
    const kit = join(root, ".claude", "factory", "lean");
    write(root, { "lean-toolchain": `${TOOLCHAIN}\n` });
    write(kit, KIT_FILES);
    mkdirSync(join(root, "home"));
    mkdirSync(join(root, "lake-cache"));
    mkdirSync(join(root, "components"));
    return body({ root, kit, component: (name) => join(root, "components", name) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Runs a toolchain command (for example `lake build Component ...`) in `cwd` with the scrubbed environment. */
export function hermetic(tree: Tree, cwd: string, command: readonly string[]): ToolResult {
  return runTool(join(ELAN_HOME, "bin", "elan"), ["run", TOOLCHAIN, ...command], {
    cwd,
    timeoutMs: 300_000,
    env: {
      HOME: join(tree.root, "home"),
      ELAN_HOME,
      PATH: [join(ELAN_HOME, "bin"), "/usr/bin", "/bin"].join(":"),
      LAKE_CACHE_DIR: join(tree.root, "lake-cache"),
      LAKE_ARTIFACT_CACHE: "false",
      LAKE_NO_CACHE: "true",
      LC_ALL: "C",
      TZ: "UTC",
    },
  });
}

export function lakeBuild(tree: Tree, componentDir: string): ToolResult {
  return hermetic(tree, componentDir, ["lake", "build", "Component", "--wfail", "--keep-toolchain", "--no-ansi"]);
}

/** The modules Lake compiled in a package folder, read off the .olean files it left, sorted. */
export function compiledModules(packageDir: string): string[] {
  try {
    return listFiles(join(packageDir, ".lake", "build", "lib", "lean"), "", (path) => path.endsWith(".olean")).map((path) => path.slice(0, -".olean".length).replaceAll("/", "."));
  } catch {
    return [];
  }
}

export function exitStatus(result: ToolResult): number | string {
  return result.kind === "exited" ? result.status : result.kind;
}

export function output(result: ToolResult): string {
  return result.kind === "spawn-error" ? result.code : `${result.stdout}\n${result.stderr}`;
}

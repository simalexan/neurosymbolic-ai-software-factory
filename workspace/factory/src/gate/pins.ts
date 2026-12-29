// Everything the gate pins: the toolchain it accepts, the axioms a theorem may rest on, the
// kernels the paranoid level must hear from, and how long a child process may take.
// A change here changes what a green verdict means, so it is one small file.

export const TOOLCHAIN = "leanprover/lean4:v4.36.0";
/** The exact bytes of the workspace's lean-toolchain file, and of the one the gate writes into its build tree. */
export const TOOLCHAIN_FILE_TEXT = `${TOOLCHAIN}\n`;

export const LEAN_VERSION = "4.36.0";
export const LEAN_COMMIT = "611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9";
/** `lean --version` must start with this. The platform triple that follows is not compared. */
export const LEAN_VERSION_PREFIX = `Lean (version ${LEAN_VERSION}, `;
/** `lake --version` must be exactly this line. */
export const LAKE_VERSION_LINE = "Lake version 5.0.0-src+611c117 (Lean version 4.36.0)";

/** Lean's three standard axioms. An allow-list: `sorry`, `native_decide` and a user axiom each show under another name. */
export const ALLOWED_AXIOMS: readonly string[] = ["propext", "Classical.choice", "Quot.sound"];

/** Modules with this name or under it are the kit library. */
export const KIT_MODULE_PREFIX = "Factory";
/** The kit module that declares every kit constant a statement may name: Machine, Never, Sometimes, FalseAsWritten. */
export const KIT_STATEMENTS_MODULE = "Factory.Statements";

/**
 * The kernels `lake check --from-export --paranoid` reports on, by the names it prints, sorted.
 * The first two are Lean's own kernel; the other four are not. con-ron is con-leche written in
 * Rust, so those four hold three sets of rules.
 * The gate requires an "accepts" line from each: a kernel that was silently left out is a failure.
 */
export const PARANOID_KERNELS: readonly string[] = ["Lean default", "Lean paranoid", "con-leche", "con-ron", "lean4lean", "nanoda"];

/**
 * Doppio's program in the kit folder, and the hash of its exact bytes. Its authors' Lean theorem
 * names this one file, so with another hash the theorem says nothing about what ran.
 */
export const DOPPIO_FILE = "vendor/doppio/doppio";
export const DOPPIO_SHA256 = "ad803a392c206e5ace44983dac0fac5e2b6b59371b280e47b41e69c58fa17bfa";

const MINUTE = 60_000;

/** Generous on purpose: a timeout turns a slow machine's verdict red, never green. */
export const TIMEOUT_MS = {
  probe: 2 * MINUTE,
  build: 60 * MINUTE,
  auditorBuild: 20 * MINUTE,
  audit: 60 * MINUTE,
  kernel: 60 * MINUTE,
  exportRun: 60 * MINUTE,
  independentKernels: 120 * MINUTE,
  // Its authors say some small correct files get no answer in any time one can wait. Three gates
  // at this limit still fit in the 45 minute CI job.
  doppio: 10 * MINUTE,
} as const;

/** One input file larger than this is refused instead of read into memory. */
export const MAX_INPUT_BYTES = 256 * 1024 * 1024;

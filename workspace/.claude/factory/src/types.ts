// The file formats every part of the factory tooling agrees on. Types only: no code lives here.
// The reference text for these formats is .claude/factory/README.md.

/** components/<name>/factory.json. Approved by the person and frozen at step 5. */
export type Manifest = {
  readonly factory: 1;
  /** The folder name under components/. Lowercase letters, digits and dashes. */
  readonly component: string;
  /** The type every goal is stated about, for example "Spec.Handler". */
  readonly implementationType: string;
  /** The constant the goals are applied to, for example "Impl.handler". */
  readonly implementation: string;
  /** The feature goals, numbered as in goals.md. */
  readonly goals: readonly ManifestGoal[];
  /** The conjunction of every goal and the theorem that proves it for the implementation. */
  readonly top: StatementAndTheorem;
  /** The bridge statement (sub-goals imply goals, for any implementation), or null when there are no sub-goals. */
  readonly bridge: StatementAndTheorem | null;
  /** Paths, relative to the component folder, that frozen.sha256 must list. */
  readonly frozen: readonly string[];
  /** When true, the proof gate is red unless every goal is broken by at least one wrong version. */
  readonly requireWrongVersionPerGoal: boolean;
};

export type ManifestGoal = {
  readonly id: number;
  /** For example "Spec.Goal1": a constant of type implementationType -> Prop, declared in Spec. */
  readonly statement: string;
  /** For example "Verdict.goal1": its type must be exactly (statement implementation). */
  readonly theorem: string;
};

export type StatementAndTheorem = {
  readonly statement: string;
  readonly theorem: string;
};

/** components/<name>/wrong.json. Written by writer agents at step 8; not frozen. */
export type WrongVersions = {
  readonly wrong: readonly WrongVersion[];
};

export type WrongVersion = {
  /** A short identifier, for example "noDedupe". */
  readonly name: string;
  /** The mistake a developer would really make, in plain words. */
  readonly mistake: string;
  /** For example "Wrong.noDedupe": a constant of the implementation type. */
  readonly implementation: string;
  /** The id of the goal it breaks. */
  readonly goal: number;
  /** For example "Wrong.noDedupe_breaks_goal1": its type must be exactly Not (statement implementation). */
  readonly theorem: string;
};

/** components/<name>/model.json. The machine the search tool explores (steps 10 to 12). Optional. */
export type ModelFile = {
  /** For example "Model.State" and "Model.Event". */
  readonly state: string;
  readonly event: string;
  /** For example "Model.machine": the machine with every rule and assumption in place. */
  readonly machine: string;
  /** What the model leaves out, one plain sentence each. Quoted every time an answer is quoted. */
  readonly bounds: readonly string[];
  /** One entry per rule or assumption that step 12 removes in turn. */
  readonly switches: readonly ModelSwitch[];
  /** The questions people in the domain ask. */
  readonly questions: readonly ModelQuestion[];
};

export type ModelSwitch = {
  /**
   * Letters and digits only, for example "dedupe". It may not be "all" in any letter case (that
   * names the full machine's certificate), and two ids may not differ by letter case alone: an
   * id becomes part of a file name, Certs/<question>_<switch>.lean.
   */
  readonly id: string;
  readonly kind: "rule" | "assumption";
  readonly sentence: string;
  /** For example "Model.without_dedupe": the machine with this one rule or assumption removed. */
  readonly machine: string;
};

export type ModelQuestion = {
  /**
   * A letter, then letters and digits only, for example "Q1": the id is the head of a Lean name
   * and of a file name, Certs/<question>_<switch or all>.lean. Two ids may not differ by letter
   * case alone.
   */
  readonly id: string;
  /** For example "Can the bell ring twice?" */
  readonly sentence: string;
  /** For example "Model.Q1": a predicate on states that is true of a bad state. */
  readonly bad: string;
};

/** components/<name>/evidence.json. Written by the search tool. A claim, never a verdict. */
export type EvidenceFile = {
  readonly component: string;
  readonly answers: readonly EvidenceAnswer[];
};

export type EvidenceAnswer = {
  readonly question: string;
  /** The id of the switch that was removed, or null for the full machine. */
  readonly without: string | null;
  readonly answer: "no" | "yes";
  /** For "no": the number of reachable states and transitions listed in the certificate. */
  readonly states: number | null;
  readonly transitions: number | null;
  /**
   * For "yes": the shortest order of events the tool found, each event as the Lean term the
   * certificate holds, for example "Model.Event.press" or "(Model.Event.pay 2)".
   */
  readonly trace: readonly string[] | null;
  /** The certificate file, relative to the component folder, for example "Certs/Q1_all.lean". */
  readonly certificate: string;
};

/**
 * A statement as the auditor rebuilds it from names: a constant, a function applied to one or
 * more arguments, or a negation (`Not` of the toolchain applied to the expression).
 */
export type TypeExpression = string | { readonly app: readonly TypeExpression[] } | { readonly not: TypeExpression };

/** One theorem the auditor must find, with exactly this statement. */
export type AuditObligation = {
  /** Letters, digits and `_ . : -`. It becomes the check id `obligation:<id>`. */
  readonly id: string;
  readonly theorem: string;
  readonly type: TypeExpression;
  /** An optional theorem may be absent (the line is then `obligation-absent:<id>`); when it is there it is checked in full. Default false. */
  readonly optional?: boolean;
  /** The one component module that must declare the theorem. Without it, any component module may. */
  readonly module?: string;
};

/** A constant of a written module that must be declared in one named component module. */
export type AuditDeclaredIn = {
  readonly constant: string;
  readonly module: string;
};

/**
 * The request file the auditor reads, as audit/README.md fixes it. The keys marked optional may
 * be left out of the file; the gate always writes every one of them except an absent conjunction.
 */
export type AuditRequest = {
  readonly componentModules: readonly string[];
  readonly frozenModules: readonly string[];
  readonly kitModulePrefix: string;
  readonly allowedAxioms: readonly string[];
  readonly obligations: readonly AuditObligation[];
  readonly specConstants?: readonly string[];
  readonly declaredIn?: readonly AuditDeclaredIn[];
  readonly conjunction?: { readonly of: string; readonly parts: readonly string[] } | null;
  readonly docs?: readonly string[];
  readonly importRules?: readonly { readonly module: string; readonly mayImport: readonly string[] }[];
};

/** One line of a verdict. Checks come in a fixed order; the first failing one is the one to read. */
export type Check = {
  readonly id: string;
  readonly ok: boolean;
  readonly detail: string;
};

export type GoalStatus = "proven" | "false as written" | "refuted for this implementation" | "unproven";

export type GateName = "proof" | "evidence" | "connect";

/** Connect gate: a goal holds for production's observed step, is shown broken by it, or neither. */
export type ObservedStatus = "holds" | "broken" | "unproven";

/** What a gate answers. Same files, same verdict: it holds no time, no duration and no absolute path. */
export type Verdict = {
  readonly factory: 1;
  readonly component: string;
  readonly gate: GateName;
  readonly verdict: "green" | "red";
  /** "paranoid" adds the independent kernels shipped with the toolchain. */
  readonly level: "standard" | "paranoid";
  readonly checks: readonly Check[];
  /** Proof gate: one entry per goal of the manifest. Empty for the other two. */
  readonly goals: readonly { readonly id: number; readonly status: GoalStatus }[];
  /** Proof gate: one entry per wrong version of wrong.json. Empty for the other two. */
  readonly wrong: readonly { readonly name: string; readonly goal: number; readonly proven: boolean }[];
  /** Evidence gate: one entry per question and per switch (and one with `without: null`). Empty for the other two. */
  readonly answers: readonly VerdictAnswer[];
  /** Connect gate only, and the key is absent from the other two: one entry per goal, about Observed.handler. */
  readonly observed?: readonly { readonly goal: number; readonly status: ObservedStatus }[];
  /** The Lean version the gate ran, for example "4.36.0". */
  readonly lean: string;
  /** SHA-256 over the sorted list of "<sha256>  <path>" lines of every file the gate compiled or read. */
  readonly inputs: string;
};

export type VerdictAnswer = {
  readonly question: string;
  readonly without: string | null;
  /** "unchecked" when Lean accepted neither a "no" nor a "yes" certificate. */
  readonly answer: "no" | "yes" | "unchecked";
};

/** Process exit codes of every bin: 0 pass or green, 1 fail or red, 2 usage error or could not run. */
export type ExitCode = 0 | 1 | 2;

/** The four agent roles the guard hook knows. */
export type FactoryRole = "factory-writer" | "factory-reader" | "factory-breaker" | "factory-gate";

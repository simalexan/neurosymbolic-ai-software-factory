// The templates: one file per file a writer produces, in the order the factory's steps ask for
// them. Together they are one complete placeholder component, so that a Lean-running test can
// freeze them as a draft and hold them to both gates (tests/lean/build/templates.test.ts). A
// template that no longer has the required shape fails there, not in a writer's hands.
//
// The files stay under templates/ and are never copied by a tool: the writer reads one, writes
// the component's own file after it and replaces every declaration.
import { join } from "node:path";

/** .claude/factory/templates/component. This file is .claude/factory/src/scaffold/templates.ts. */
export const TEMPLATE_DIR = join(import.meta.dirname, "..", "..", "templates", "component");

/** As the tools print it: relative to the workspace root. */
export const TEMPLATE_DIR_SHOWN = ".claude/factory/templates/component";

export const TEMPLATE_README = "README.md";

export type Template = {
  /** Relative to templates/component/, and to the component folder once the writer has written the file. */
  readonly path: string;
  /** The writer task that produces the file (agents/factory-writer.md). */
  readonly task: "spec" | "bridge" | "implementation" | "wrong-versions" | "model";
  /** The step of FACTORY.md. */
  readonly step: number;
};

/** In the order they are written. */
export const TEMPLATES: readonly Template[] = [
  { path: "Spec.lean", task: "spec", step: 3 },
  { path: "factory.json", task: "spec", step: 3 },
  { path: "Check.lean", task: "spec", step: 4 },
  { path: "Bridge.lean", task: "bridge", step: 6 },
  { path: "Impl.lean", task: "implementation", step: 7 },
  { path: "Proofs.lean", task: "implementation", step: 7 },
  { path: "Verdict.lean", task: "implementation", step: 7 },
  { path: "Wrong.lean", task: "wrong-versions", step: 8 },
  { path: "wrong.json", task: "wrong-versions", step: 8 },
  { path: "Model.lean", task: "model", step: 10 },
  { path: "model.json", task: "model", step: 10 },
  { path: "tools/model.ts", task: "model", step: 10 },
];

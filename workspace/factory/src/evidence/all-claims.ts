// Step 12 of FACTORY.md as a function: every question, asked of the full machine and of each
// machine with one switch removed. Each machine is explored once; its list of reachable states
// does not depend on the question.
import { claim, machinesOf, oneLine, type Claim } from "./claim.ts";
import type { LoadedModel } from "./load-model.ts";
import { explore, type Exploration } from "./search.ts";

export type Failure = { readonly question: string; readonly without: string | null; readonly problem: string };

export type AllClaims = {
  /** In model.json's order: question by question, the full machine first, then each switch. */
  readonly claims: readonly Claim[];
  readonly failures: readonly Failure[];
};

export function allClaims(loaded: LoadedModel, maxStates: number): AllClaims {
  const { modelFile, model } = loaded;
  const machines = machinesOf(modelFile);
  const explored = machines.map((machine): Exploration<unknown> | string => {
    try {
      return explore(model, machine.off, maxStates);
    } catch (error) {
      return `tools/model.ts failed: ${oneLine(error)}`;
    }
  });

  const claims: Claim[] = [];
  const failures: Failure[] = [];
  for (const question of modelFile.questions) {
    machines.forEach((machine, index) => {
      const found = explored[index];
      const result = found === undefined || typeof found === "string" ? { ok: false as const, problem: found ?? "the machine was not explored" } : claim(modelFile, model, machine, found, question.id);
      if (result.ok) claims.push(result.claim);
      else failures.push({ question: question.id, without: machine.without, problem: result.problem });
    });
  }
  return { claims, failures };
}

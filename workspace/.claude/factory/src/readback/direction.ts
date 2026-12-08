// Every refusal of the read-back and freeze tools ends by saying who acts next. Three can:
//   - the writer: the agent that writes Spec.lean, factory.json and the other component files;
//   - the main session: it runs the read-back (the bundle, a reader that has seen nothing,
//     `save` of its answer, and every `record`), and it carries the person's choices to `resolve`;
//   - the person: the sentences, a choice, an approval.
// The guard draws the same line: it refuses `read-back.ts record`, `resolve` and `breaker` to
// every factory agent, so a line that sent the writer to record would send it to a refusal.
// One function builds that ending, so a test can hold every refusal to it.

export type Actor = "writer" | "main session" | "person";

export type Next = { readonly who: Actor; readonly what: string };

export function next(who: Actor, what: string): Next {
  return { who, what };
}

/** `<fact>; next: the <writer|main session|person> <what>`. One line. */
export function withNext(fact: string, direction: Next): string {
  return `${fact}; next: the ${direction.who} ${direction.what}`;
}

/** What a test asks of every refusal line. */
export const NEXT_PATTERN = /; next: the (?:writer|main session|person) \S/;

/** The read-back the main session runs: a bundle, a reader that has seen nothing, its answer saved per goal, one record per goal. */
export const RUN_READ_BACK = "runs the read-back (bundle, a fresh reader, save, record)";
export const RUN_READ_BACK_AGAIN = "runs the read-back again (bundle, a fresh reader, save, record)";

/** The ending of a writer's step after which the main session reads back again. */
export const THEN_READ_BACK_AGAIN = `then the main session ${RUN_READ_BACK_AGAIN}`;

// The README that lies beside the reader's copy of Spec.lean. It is fixed text plus the component
// name, the number of goals and the names of imported modules: nothing in it comes from goals.md,
// world.md or a comment, so it cannot carry the person's wording.
//
// The answer form is the one the factory-reader agent is given. The two must stay the same.

function goalRange(goals: number): string {
  return goals === 1 ? "`Goal1`" : `\`Goal1\` to \`Goal${goals}\``;
}

export function renderBundleReadme(component: string, goals: number, imports: readonly string[]): string {
  const lines = [
    `# Reader bundle: ${component}`,
    "",
    "This folder holds one file to read: `Spec.lean`, the Lean goals of one component with every",
    "comment removed. Its line numbers are those of the original file. Names and string literals",
    "are part of the Lean and are shown as written. A name is a label the writer chose, not a meaning.",
    "",
    "Nothing here says what the goals were meant to say, and you must not look for it. Someone else",
    "lays your reading beside a sentence a person wrote. Your reading is worth something only if you",
    "have not seen that sentence.",
    "",
    "## What to answer",
    "",
    `One block per goal, for ${goalRange(goals)} in order (\`def GoalN (h : Handler) : Prop\` in namespace \`Spec\`):`,
    "",
    "    Goal <N>",
    "    Guarantees: <one or two plain sentences, with every condition under which it holds>",
    "    Does not say: <what a reader could expect and the statement leaves out, one line each>",
    "    Empty: <no | suspected, true of any code | suspected, true of no code> — <why, in one sentence>",
    "",
    "Then one line `Gaps:` with each name `Spec.lean` uses that neither it nor Lean itself (core Lean",
    "and `Std`) defines, or `none`. Name a gap; never guess what it means.",
    "",
    "## How to read",
    "",
    "- Unfold every name a goal uses, down to what `Spec.lean` defines, before you write a word.",
    "- Say the quantifiers: for every what, and under which conditions. A hypothesis of a goal is a",
    "  condition of the promise and belongs in your sentence.",
    "- Say which histories the world allows: repeats, any order, a limit on how many calls.",
    "- Try the implementation that does nothing. If the goal holds for it, the goal only forbids.",
    "- Plain words. A person who reads no Lean must understand each sentence.",
    "- Say what the Lean says, never what it is probably for. Propose no repair.",
    "- Read the goals only. `SubN`, `SubGoals` and `Bridge` are answered for by a proof.",
  ];
  if (imports.length > 0) {
    lines.push("", `\`Spec.lean\` imports ${imports.map((name) => `\`${name}\``).join(", ")}. Those files are not in this folder: every name they define is a gap.`);
  }
  return `${lines.join("\n")}\n`;
}

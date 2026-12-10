// The set of removed switches a model's step function is given. A misspelt id in `off.has("dedup")`
// would otherwise answer false for ever: the rule would look switched on in every machine, and the
// map of what holds up each guarantee would show it idle for the wrong reason. Here it throws.

export class SwitchSet extends Set<string> {
  readonly known: ReadonlySet<string>;

  /** `known` are the ids the model lists; `removed` are the ones switched off. Throws on a removed id that is not known. */
  constructor(known: readonly string[], removed: readonly string[]) {
    super();
    this.known = new Set(known);
    for (const id of removed) {
      if (!this.known.has(id)) throw new Error(`no switch ${JSON.stringify(id)}: the model lists ${known.length === 0 ? "no switches" : known.map((k) => JSON.stringify(k)).join(", ")}`);
      this.add(id);
    }
  }

  override has(id: string): boolean {
    if (!this.known.has(id)) throw new Error(`step asked about the switch ${JSON.stringify(id)}, which the model does not list in \`switches\``);
    return super.has(id);
  }
}

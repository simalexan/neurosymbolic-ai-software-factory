// What the guard read in the command of one Bash call. Read once per request; several rules ask.
import type { GuardRequest, World } from "../types.ts";
import { readCommand, type CommandReading, type SimpleCommand } from "./read-command.ts";
import { shellWrites, type ShellWrites } from "./resolve-targets.ts";

export type ShellView = {
  /** The command's text, or "" when the call holds none. */
  readonly text: string;
  readonly reading: CommandReading;
  /** What the command writes to. Empty when the command could not be read. */
  readonly writes: ShellWrites;
  /** Why the guard cannot tell what the command does, or null when it can. */
  readonly unreadable: string | null;
};

const views = new WeakMap<GuardRequest, ShellView>();

export function shellView(request: GuardRequest, world: World): ShellView {
  const known = views.get(request);
  if (known !== undefined) return known;
  const command = request.input["command"];
  const text = typeof command === "string" ? command : "";
  const reading: CommandReading = text === "" ? { ok: false, why: "the call holds no command" } : readCommand(text, world.home);
  const writes: ShellWrites = reading.ok ? shellWrites(reading.commands, request.cwd, world.home) : { targets: [], unreadable: null };
  const view: ShellView = { text, reading, writes, unreadable: reading.ok ? writes.unreadable : reading.why };
  views.set(request, view);
  return view;
}

export function commandsOf(view: ShellView): readonly SimpleCommand[] {
  return view.reading.ok ? view.reading.commands : [];
}

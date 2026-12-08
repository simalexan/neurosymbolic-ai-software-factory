// From words to programs: wrappers, control words and `sh -c` are taken off, and what cannot be
// followed is refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readCommand } from "../../src/guard/shell/read-command.ts";

function programs(text: string): string[] {
  const reading = readCommand(text, "/home/someone");
  assert.ok(reading.ok, `${JSON.stringify(text)}: ${reading.ok ? "" : reading.why}`);
  return reading.commands.map((command) => [command.name, ...command.args.map((word) => word.text)].join(" ") + (command.moreArgs ? " …" : ""));
}

function why(text: string): string {
  const reading = readCommand(text, "/home/someone");
  assert.ok(!reading.ok, `${JSON.stringify(text)} was read`);
  return reading.why;
}

test("a program is known by its name, whatever folder it is called from", () => {
  assert.deepEqual(programs("/bin/rm -f Spec.lean"), ["rm -f Spec.lean"]);
  assert.deepEqual(programs("./node_modules/.bin/tsc --noEmit"), ["tsc --noEmit"]);
  assert.deepEqual(programs("\\rm Spec.lean"), ["rm Spec.lean"]);
});

test("assignments and control words are not programs", () => {
  assert.deepEqual(programs("FOO=1 BAR=\"$x\" rm Spec.lean"), ["rm Spec.lean"]);
  assert.deepEqual(programs("x=1"), []);
  assert.deepEqual(programs('export PATH="$HOME/.elan/bin:$PATH" && lake build --wfail'), ["export PATH=$HOME/.elan/bin:$PATH", "lake build --wfail"]);
  assert.deepEqual(programs("if test -f a; then rm a; else rm b; fi"), ["test -f a", "rm a", "rm b"]);
  assert.deepEqual(programs("while true; do rm a; done"), ["true", "rm a"]);
  assert.deepEqual(programs("for f in a b c; do rm x; done"), ["rm x"]);
  assert.deepEqual(programs("! rm a"), ["rm a"]);
  assert.deepEqual(programs("{ rm a; rm b; }"), ["rm a", "rm b"]);
  // A quoted control word is an ordinary program name.
  assert.deepEqual(programs("'if' x"), ["if x"]);
});

test("wrappers are taken off with their own options", () => {
  assert.deepEqual(programs("env -i FOO=1 rm a"), ["rm a"]);
  assert.deepEqual(programs("env -u HOME rm a"), ["rm a"]);
  assert.deepEqual(programs("command rm a"), ["rm a"]);
  assert.deepEqual(programs("command -v lake"), []);
  assert.deepEqual(programs("nohup rm a"), ["rm a"]);
  assert.deepEqual(programs("nice -n 5 rm a"), ["rm a"]);
  assert.deepEqual(programs("time -p rm a"), ["rm a"]);
  assert.deepEqual(programs("timeout 60 rm a"), ["rm a"]);
  assert.deepEqual(programs("timeout -s KILL 60 rm a"), ["rm a"]);
  assert.deepEqual(programs("stdbuf -oL -eL rm a"), ["rm a"]);
  assert.deepEqual(programs("exec rm a"), ["rm a"]);
  assert.deepEqual(programs("repeat 3 rm a"), ["rm a"]);
  assert.deepEqual(programs("sudo rm a"), ["rm a"]);
  assert.deepEqual(programs("timeout 5 env X=1 nice command rm a"), ["rm a"]);
  assert.deepEqual(programs("ls | xargs rm -f"), ["ls", "rm -f …"]);
  assert.deepEqual(programs("ls | xargs -n 1 -I{} mv {} /tmp"), ["ls", "mv {} /tmp …"]);
  assert.deepEqual(programs("ls | xargs"), ["ls"]);
});

test("the script of `sh -c` is read like the command itself", () => {
  assert.deepEqual(programs("bash -c 'cd a && rm b'"), ["cd a", "rm b"]);
  assert.deepEqual(programs('sh -c "rm a; rm b"'), ["rm a", "rm b"]);
  assert.deepEqual(programs("bash -lc 'rm a'"), ["rm a"]);
  assert.deepEqual(programs("bash -o pipefail -c 'rm a'"), ["rm a"]);
  assert.deepEqual(programs("zsh -c 'bash -c \"rm a\"'"), ["rm a"]);
  assert.deepEqual(programs("bash build.sh"), ["bash build.sh"]);
  assert.match(why('bash -c "$SCRIPT"'), /runs a script the shell computes/);
  assert.match(why("bash -c"), /runs a script the shell computes/);
  assert.match(why("echo 'rm a' | sh"), /reads its commands from stdin/);
  assert.match(why("bash -s <<'EOF'\nrm a\nEOF"), /reads its commands from stdin/);
  assert.match(why("bash -c 'echo `rm a`'"), /backtick/);
});

test("what runs unseen text is refused", () => {
  assert.match(why("eval rm a"), /`eval` runs text the guard cannot see/);
  assert.match(why("source ./env.sh"), /`source` runs text/);
  assert.match(why(". ./env.sh"), /`\.` runs text/);
  assert.match(why("$CMD a"), /name of a command is computed/);
  assert.match(why('"$HOME/bin/tool" a'), /name of a command is computed/);
  assert.match(why("sudo -u root rm a"), /`sudo` is used with options/);
  assert.match(why("env -S 'rm a'"), /env -S/);
  assert.match(why("case x in x) rm a;; esac"), /./);
  assert.match(why("function f { rm a; }"), /`function`/);
  // An option of a wrapper that this reader does not know must not pass for the program.
  // The value of the unknown option would pass for the program, and `rm a` for its arguments.
  assert.match(why("nice --unknown-option 5 rm a"), /`nice` is used with an option the guard does not know/);
  assert.match(why("timeout --unknown 60 rm a"), /`timeout` is used with an option the guard does not know/);
  assert.match(why("builtin -x rm a"), /`builtin` is used with options/);
});

test("a bare redirection is kept", () => {
  const reading = readCommand("> Spec.lean", "/home/someone");
  assert.ok(reading.ok);
  assert.deepEqual(reading.commands.map((command) => [command.name, command.redirects.map((redirect) => redirect.target.text)]), [["", ["Spec.lean"]]]);
  const wrapped = readCommand("bash -c 'echo a' > Spec.lean", "/home/someone");
  assert.ok(wrapped.ok);
  assert.deepEqual(wrapped.commands.map((command) => [command.name, command.redirects.map((redirect) => redirect.target.text)]), [["echo", []], ["", ["Spec.lean"]]]);
});

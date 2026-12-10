// The shell reader against the shell itself. The words the reader finds must be the words /bin/sh
// hands to a command, on fixed cases and on random quoted words.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { lexShell } from "../../src/guard/shell/lex.ts";

const HOME = "/home/someone";

function words(source: string): string[][] {
  const lexed = lexShell(source, HOME);
  assert.ok(lexed.ok, `${JSON.stringify(source)}: ${lexed.ok ? "" : lexed.why}`);
  return lexed.commands.map((command) => command.words.map((word) => word.text));
}

function why(source: string): string {
  const lexed = lexShell(source, HOME);
  assert.ok(!lexed.ok, `${JSON.stringify(source)} was read`);
  return lexed.why;
}

test("a backslash at the very end of the text is read as computed: bash and zsh drop it, dash keeps it", () => {
  const read = (source: string) => {
    const lexed = lexShell(source, HOME);
    assert.ok(lexed.ok, source);
    return lexed.commands.map((command) => command.words.map((word) => [word.text, word.dynamic]));
  };
  assert.deepEqual(read("rm Spec.lean\\"), [[["rm", false], ["Spec.lean", true]]]);
  assert.deepEqual(read("rm Spec.lean \\"), [[["rm", false], ["Spec.lean", false], ["\\", true]]]);
  assert.deepEqual(read("rm Spec.lean\\\nx"), [[["rm", false], ["Spec.leanx", false]]]);
  assert.match(why("echo > \\"), /word is missing/);
});

test("quotes and escapes give the words the shell gives", () => {
  assert.deepEqual(words(`rm 'a b' "c d" e\\ f g"h"'i'`), [["rm", "a b", "c d", "e f", "ghi"]]);
  assert.deepEqual(words(`echo "a\\"b" 'c"d' "e'f" "\\\\" "\\n"`), [["echo", 'a"b', 'c"d', "e'f", "\\", "\\n"]]);
  assert.deepEqual(words("echo '' \"\" x"), [["echo", "", "", "x"]]);
  assert.deepEqual(words("r\\m Spec.lean"), [["rm", "Spec.lean"]]);
  assert.deepEqual(words("'rm' \"Spec.lean\""), [["rm", "Spec.lean"]]);
  assert.deepEqual(words("echo a\\\nb"), [["echo", "ab"]]);
  assert.deepEqual(words("echo a # rm Spec.lean\necho b#c"), [["echo", "a"], ["echo", "b#c"]]);
});

test("separators split commands; brackets nest", () => {
  assert.deepEqual(words("a && b || c; d | e |& f & g\nh"), [["a"], ["b"], ["c"], ["d"], ["e"], ["f"], ["g"], ["h"]]);
  assert.deepEqual(words("(cd x && rm y); z"), [["cd", "x"], ["rm", "y"], ["z"]]);
  assert.deepEqual(words("echo $(cat a; rm b) c"), [["cat", "a"], ["rm", "b"], ["echo", "$(cat a; rm b)", "c"]]);
  assert.deepEqual(words('echo "x $(rm b) y"'), [["rm", "b"], ["echo", "x $(rm b) y"]]);
  assert.deepEqual(words("a;b"), [["a"], ["b"]]);
});

test("what the shell computes is marked, and what it expands is marked", () => {
  const lexed = lexShell('rm $F "${G}/x" ~/y ~root/z *.lean "*.lean" a{b,c} {} $((1+2)) \\*', HOME);
  assert.ok(lexed.ok);
  const got = (lexed.commands[0]?.words ?? []).map((word) => [word.text, word.dynamic, word.glob]);
  assert.deepEqual(got, [
    ["rm", false, false],
    ["$F", true, false],
    ["${G}/x", true, false],
    ["/home/someone/y", false, false],
    ["~root/z", true, false],
    ["*.lean", false, true],
    ["*.lean", false, false],
    ["a{b,c}", false, true],
    ["{}", false, false],
    ["$((1+2))", true, false],
    ["*", false, false],
  ]);
});

test("redirections that write are kept with their targets; reads and descriptor copies are dropped", () => {
  const lexed = lexShell("cmd a > out 2>> log <in 2>&1 >&2 &> both >| force <> rw 3>&- >& file", HOME);
  assert.ok(lexed.ok);
  assert.deepEqual(lexed.commands[0]?.words.map((word) => word.text), ["cmd", "a"]);
  assert.deepEqual(lexed.commands[0]?.redirects.map((redirect) => `${redirect.op} ${redirect.target.text}`), ["> out", ">> log", "&> both", ">| force", "<> rw", ">& file"]);
  const bare = lexShell("> Spec.lean", HOME);
  assert.ok(bare.ok);
  assert.deepEqual(bare.commands[0]?.redirects.map((redirect) => redirect.target.text), ["Spec.lean"]);
  // zsh: `>!` and `>>!` overwrite whatever `noclobber` says; the mark is not part of the name.
  const forced = lexShell("echo x >! Spec.lean >>! goals.md >!world.md", HOME);
  assert.ok(forced.ok);
  assert.deepEqual(forced.commands[0]?.redirects.map((redirect) => redirect.target.text), ["Spec.lean", "goals.md", "world.md"]);
  const glued = lexShell("echo x>Spec.lean", HOME);
  assert.ok(glued.ok);
  assert.deepEqual(glued.commands[0]?.redirects.map((redirect) => redirect.target.text), ["Spec.lean"]);
});

test("a heredoc body is data, and the command after it is read", () => {
  assert.deepEqual(words("cat > f <<'EOF'\nrm Spec.lean\n$(rm x) `rm y`\nEOF\necho done"), [["cat"], ["echo", "done"]]);
  assert.deepEqual(words("cat <<EOF > f\nplain text\nEOF"), [["cat"]]);
  assert.deepEqual(words("cat <<-EOF\n\tindented\n\tEOF\nnext"), [["cat"], ["next"]]);
  assert.deepEqual(words("cat <<A <<'B'\none\nA\ntwo\nB\nafter"), [["cat"], ["after"]]);
  assert.deepEqual(words("cat <<< 'rm Spec.lean'"), [["cat"]]);
  assert.match(why("cat <<EOF\n$(rm Spec.lean)\nEOF"), /unquoted heredoc/);
  assert.match(why("cat <<EOF\nnever closed"), /heredoc has no end line/);
  assert.match(why("cat <<EOF"), /heredoc has no end line/);
});

test("what the reader cannot read it refuses, with the reason", () => {
  assert.match(why("echo `rm Spec.lean`"), /backtick/);
  assert.match(why('echo "`rm Spec.lean`"'), /backtick/);
  assert.match(why("diff <(cat a) <(cat b)"), /process substitution/);
  assert.match(why("tee >(cat > Spec.lean)"), /process substitution/);
  assert.match(why("echo 'unclosed"), /quote is not closed/);
  assert.match(why('echo "unclosed'), /quote is not closed/);
  assert.match(why("(echo a"), /bracket is not closed/);
  assert.match(why("echo a)"), /bracket is not opened/);
  assert.match(why("f() { rm Spec.lean; }; f"), /function/);
  assert.match(why("x=(a b)"), /array/);
  assert.match(why("((i++))"), /arithmetic/);
  assert.match(why("case $x in a) rm y;; esac"), /function|case|bracket/);
  assert.match(why("echo ${x:-$(rm y)}"), /substitution/);
  assert.match(why("echo ${x:-`rm y`}"), /substitution/);
  assert.match(why("echo >"), /word is missing/);
  assert.match(why("x".repeat(200_001)), /too long/);
});

test("a quote inside ${…} does not swallow the commands after it", () => {
  // A brace counted inside the quote would end the expansion early and hide `rm`.
  assert.deepEqual(words('echo ${x:-"}"} ; rm Spec.lean ; echo "'.slice(0, -8)), [["echo", '${x:-"}"}'], ["rm", "Spec.lean"]]);
});

// A fixed pseudo-random sequence, so that a failure can be run again.
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("random words: where the reader gives a plain word, /bin/sh gives the same word; where it refuses, so does the shell", { skip: !existsSync("/bin/sh") }, () => {
  const alphabet = ["a", "b", "x", " ", " ", "'", '"', "\\", "#", "*", "?", "=", "~", "/", ".", "-", "\t", "[", "]", "{", "}", ",", "!", "%", "+", ":", "@", "^"];
  const random = mulberry32(20261208);
  const dir = mkdtempSync(join(tmpdir(), "factory-guard-sh-"));
  const samples = 300;
  let agreed = 0;
  let refused = 0;
  let computed = 0;
  try {
    for (let sample = 0; sample < samples; sample += 1) {
      const length = 1 + Math.floor(random() * 14);
      let text = "";
      for (let i = 0; i < length; i += 1) text += alphabet[Math.floor(random() * alphabet.length)] ?? "a";
      const source = `printf '%s\\n' ${text}`;
      // An empty PATH: nothing but the builtin can run.
      const shell = spawnSync("/bin/sh", ["-c", source], { cwd: dir, env: { PATH: "/nonexistent", HOME }, encoding: "utf8" });
      const lexed = lexShell(source, HOME);
      if (!lexed.ok) {
        assert.notEqual(shell.status, 0, `the reader refused ${JSON.stringify(source)} (${lexed.why}) and the shell ran it`);
        refused += 1;
        continue;
      }
      assert.equal(shell.status, 0, `the reader read ${JSON.stringify(source)} and the shell refused it: ${shell.stderr}`);
      assert.equal(lexed.commands.length, 1, source);
      const read = (lexed.commands[0]?.words ?? []).slice(2);
      // A word the reader marks as computed or as a pattern makes no claim about its final text.
      if (read.some((word) => word.dynamic || word.glob)) {
        computed += 1;
        continue;
      }
      // printf prints one line per argument, and a single empty line when it has none.
      const expected = read.length === 0 ? "\n" : read.map((word) => `${word.text}\n`).join("");
      assert.equal(shell.stdout, expected, JSON.stringify(source));
      agreed += 1;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(agreed + refused + computed, samples);
  assert.ok(agreed > 60, `only ${agreed} samples were read as plain words`);
  assert.ok(refused > 60, `only ${refused} samples were refused by both`);
});

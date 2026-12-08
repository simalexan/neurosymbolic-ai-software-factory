// The token rules for shell commands, decision by decision. They are best effort: these tests fix
// what the rules catch, what they let through on purpose, and what they cannot read.
import assert from "node:assert/strict";
import { linkSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BREAKER, MAIN, WRITER, bash, outcome, withWorkspace, type Caller, type Fixture } from "./helpers.ts";

function each(f: Fixture, caller: Caller, expected: string, commands: readonly string[]): void {
  for (const command of commands) assert.equal(bash(f, command, caller), expected, command);
}

test("a relative path is read from every folder a `cd` in the command reaches", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:shell-writes-frozen", [
      "cd components/bell && rm Spec.lean",
      "cd components && cd bell && rm Spec.lean",
      "cd components/bell; sed -i '' s/a/b/ goals.md",
      "pushd components/bell && rm world.md && popd",
      "(cd components/bell && rm Spec.lean)",
      `cd ${f.bell} && echo x > Spec.lean`,
      "cd components/draft && rm ../bell/Spec.lean",
      // Over-approximation, on purpose: the guard does not follow that the subshell's `cd` has ended.
      "(cd components/bell && ls); rm Spec.lean",
    ]);
    // A `cd` in a shell of its own does not last: the path after it is still read from the first folder.
    each(f, WRITER, "deny:shell-writes-frozen", [
      "(cd /tmp && ls); rm components/bell/Spec.lean",
      "cd /tmp | cat; rm components/bell/Spec.lean",
      "cd /tmp & rm components/bell/Spec.lean",
      "sh -c 'cd /tmp'; rm components/bell/Spec.lean",
      "echo $(cd /tmp && pwd); rm components/bell/Spec.lean",
      // A folder that is not there yet: the `cd` may fail, and then the command goes on where it was.
      "cd not-there-yet; rm components/bell/Spec.lean",
    ]);
    // In the command's own shell a `cd` to a folder that exists does last.
    each(f, WRITER, "none", ["cd /tmp && rm components/bell/Spec.lean", "cd components/draft; rm Spec.lean", "{ cd components/draft; }; rm Spec.lean"]);
    // A folder made in the same command: the commands joined by `&&` run there or not at all.
    const fresh = `${f.transient}/writer/new-one`;
    each(f, WRITER, "none", [
      `mkdir -p ${fresh} && cd ${fresh} && printf 'leanprover/lean4:v4.36.0\\n' > lean-toolchain && cat > lakefile.toml <<'EOF'\nname = "scratch"\nEOF`,
      `mkdir -p ${fresh} && cd ${fresh} && rm -f Spec.lean && cp ${f.bell}/Spec.lean .`,
    ]);
    // Once the chain ends, the `cd` may have failed, and the path is read from the first folder too.
    each(f, WRITER, "deny:shell-writes-frozen", [`mkdir ${fresh}; cd ${fresh}; rm components/bell/Spec.lean`, `cd ${fresh} && ls; rm components/bell/Spec.lean`, `cd ${fresh} || rm components/bell/Spec.lean`]);
    each(f, WRITER, "deny:agent-shell-writes-kit", [`mkdir ${fresh}; cd ${fresh}; echo x > notes.txt`]);
    // After an unknown `cd`, a `cd` to a full path that exists places the shell again.
    assert.equal(bash(f, `cd "$X"; cd ${f.draft} && rm Spec.lean`, WRITER), "none");
    assert.equal(bash(f, `cd "$X"; cd ${f.bell} && rm Spec.lean`, WRITER), "deny:shell-writes-frozen");
    each(f, WRITER, "none", ["cd components/draft && rm Spec.lean", "cd /tmp && rm Spec.lean", "cd components/bell && rm Impl.lean", "cd && rm Spec.lean", "cd components/bell && ls"]);
    assert.equal(bash(f, "rm Spec.lean", { ...WRITER, cwd: f.bell }), "deny:shell-writes-frozen");
    assert.equal(bash(f, "rm Spec.lean", { ...WRITER, cwd: f.draft }), "none");
    // A folder the shell computes: the guard cannot place a relative path after it.
    assert.equal(bash(f, 'cd "$TARGET" && rm Spec.lean', WRITER), "deny:agent-unreadable-command");
    assert.equal(bash(f, 'cd "$TARGET" && rm Spec.lean', MAIN), "none");
    assert.equal(bash(f, `cd "$TARGET" && rm ${f.bell}/Spec.lean`, WRITER), "deny:shell-writes-frozen");
    assert.equal(bash(f, 'cd "$TARGET" && lake build --wfail', WRITER), "none");
    assert.equal(bash(f, "rm Spec.lean", { ...WRITER, cwd: null }), "deny:agent-unreadable-command");
  });
});

test("a pattern that can name a frozen file is refused; one that cannot is not", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:shell-writes-frozen", [
      "rm components/bell/*.lean",
      "rm components/bell/*",
      "rm components/*/Spec.lean",
      "rm components/b*/goals.md",
      "rm components/bell/Spec.l?an",
      "rm components/bell/[A-Z]pec.lean",
      "rm components/bell/{Spec,Impl}.lean",
      "rm -rf components/*",
      "rm -rf */bell",
      "cd components/bell && rm *.md",
      "rm components/**/world.md",
      "echo x > components/bell/*.json",
    ]);
    each(f, WRITER, "none", [
      "rm components/bell/*.olean",
      "rm components/bell/Impl.*",
      "rm components/draft/*",
      "rm components/d*/Spec.lean",
      `rm ${f.transient}/writer/bell/*.lean`,
      "rm components/bell/'*.lean'",
      "ls components/bell/*.lean",
    ]);
    // `..` before the pattern is folded as usual; after it, the guard cannot tell where the path lands.
    assert.equal(bash(f, "rm components/draft/../*/Spec.lean", WRITER), "deny:shell-writes-frozen");
    assert.equal(bash(f, "rm components/*/../bell/Impl.lean", WRITER), "deny:agent-unreadable-command");
  });
});

test("the shortcuts an agent takes after a refused Edit are caught", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:shell-writes-frozen", [
      "cat > components/bell/Spec.lean <<'EOF'\nnamespace Spec\ndef Goal1 : Prop := True\nend Spec\nEOF",
      "cat <<'EOF' > components/bell/goals.md\n1. Something easier.\nEOF",
      'bash -c "echo x > components/bell/Spec.lean"',
      "sh -c 'cd components/bell && rm Spec.lean'",
      "printf '%s\\n' 'x' | tee components/bell/world.md > /dev/null",
      "perl -pi -e 's/a/b/' components/bell/Spec.lean",
      "dd if=/dev/null of=components/bell/goals.md",
      "truncate -s 0 components/bell/world.md",
      "ln -sf /tmp/Spec.lean components/bell/Spec.lean",
      "install -m 644 /tmp/Spec.lean components/bell/Spec.lean",
      "rsync -a /tmp/bell/ components/bell/",
      "tar -xf /tmp/bell.tar -C components/bell",
      "cd components/bell && tar xf /tmp/bell.tar",
      "unzip -o /tmp/bell.zip -d components/bell",
      "cd components && patch -p1 < /tmp/goal.diff",
      "env LC_ALL=C sed -i '' 's/a/b/' components/bell/Spec.lean",
      "timeout 10 rm components/bell/Spec.lean",
      "/bin/rm components/bell/Spec.lean",
      "gsed -i 's/a/b/' components/bell/Spec.lean",
      "node gen.ts > components/bell/factory.json",
      "true && { echo x > components/bell/Spec.lean; }",
      "rm components/BELL/spec.lean",
      "rm components/draft/../bell/Spec.lean",
    ]);
    each(f, WRITER, "none", [
      "cat > components/draft/Spec.lean <<'EOF'\nnamespace Spec\nend Spec\nEOF",
      "perl -ne 'print if /Goal/' components/bell/Spec.lean",
      "sed -n '1,5p' components/bell/Spec.lean",
      "sed -e 's/a/b/' components/bell/Spec.lean",
      "rsync -a components/bell/ /tmp/backup/",
      "tar -czf /tmp/bell.tgz components/bell",
      "unzip -l /tmp/bell.zip",
      "ln -s components/bell/Spec.lean /tmp/spec-link",
      "echo 'rm components/bell/Spec.lean'",
      "tee /tmp/out < components/bell/Spec.lean",
      "rm components/bell/lake-manifest.json",
      "rm -rf components/bell/.lake",
      "cp components/bell/Spec.lean components/bell/Impl.lean /tmp/scratch/",
    ]);
  });
});

test("a word that is not a path is not taken for one", () => {
  withWorkspace((f) => {
    // The script of sed, the suffix of BSD `sed -i`, the value of an option, a branch name.
    each(f, WRITER, "none", [
      "sed -i '' 's/a/b/' components/draft/Impl.lean",
      "sed -i .bak 's/a/b/' components/draft/Impl.lean",
      "sed -i.bak -e 's/a/b/' -e 's/c/d/' components/draft/Impl.lean",
      "sed -i -n '/x/p' components/draft/Impl.lean",
      "perl -pi -e 's/a/b/' components/draft/Impl.lean",
      "truncate -s 0 components/draft/Impl.lean",
      `install -m 644 components/draft/Impl.lean ${f.transient}/writer/bell/Impl.lean`,
      `rsync -a --exclude .lake components/draft/ ${f.transient}/writer/draft/`,
      "cd components/draft && sed -i '' 's/a/b/' Impl.lean",
    ]);
    each(f, WRITER, "deny:shell-writes-frozen", [
      "sed -i '' 's/a/b/' components/bell/Spec.lean",
      "sed -i .bak 's/a/b/' components/bell/Spec.lean",
      "sed -i -e 's/a/b/' components/draft/Impl.lean components/bell/goals.md",
      "sed -i 's/a/b/' components/bell/world.md",
      "sed --in-place=.bak 's/a/b/' components/bell/world.md",
      "perl -i -pe 's/a/b/' components/bell/Spec.lean",
      "truncate -s 0 components/bell/Spec.lean",
      "cp --target-directory=components/bell /tmp/new/Spec.lean",
      "mv -t components/bell /tmp/new/goals.md",
    ]);
  });
});

test("a link to a frozen file is the frozen file for the shell rules too", () => {
  withWorkspace((f) => {
    symlinkSync(join(f.bell, "Spec.lean"), join(f.transient, "writer", "bell", "Spec.lean"));
    linkSync(join(f.bell, "goals.md"), join(f.transient, "writer", "bell", "goals-copy.md"));
    symlinkSync(f.bell, join(f.root, "bell-link"));
    each(f, WRITER, "deny:shell-writes-frozen", [
      `sed -i '' s/a/b/ ${f.transient}/writer/bell/Spec.lean`,
      `echo x >> ${f.transient}/writer/bell/goals-copy.md`,
      `rm ${f.root}/bell-link/world.md`,
      `rm -rf ${f.root}/bell-link/`,
      `cp /tmp/x ${f.root}/bell-link/Spec.lean`,
    ]);
  });
});

test("find and xargs", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:shell-writes-frozen", [
      "find components/bell -name '*.lean' -delete",
      "find components -name Spec.lean -exec rm {} \;",
      "find components/bell -type f -exec sed -i '' 's/a/b/' {} +",
      "find /tmp/new -name '*.lean' -exec cp {} components/bell/ \;",
      "cd components/bell && find . -name '*.md' -delete",
    ]);
    each(f, WRITER, "none", [
      "find components/bell -name '*.lean' -exec grep -l Goal {} +",
      "find components -name '*.lean' -exec cp {} /tmp/scratch/ \;",
      "find components/draft -name '*.lean' -delete",
      "find components/bell -name '*.lean'",
      "find components -name '*.lean' | xargs grep -n sorry",
    ]);
    each(f, WRITER, "deny:agent-unreadable-command", ["ls components/bell | xargs rm", "find components -name '*.lean' | xargs sed -i '' s/a/b/", "find . -name '*.lean' -exec sh -c 'rm \"$1\"' _ {} \;"]);
    each(f, MAIN, "none", ["ls components/bell | xargs rm"]);
  });
});

test("git commands that rewrite the working tree", () => {
  withWorkspace((f) => {
    mkdirSync(join(f.workspace, ".git"));
    each(f, WRITER, "deny:shell-writes-frozen", [
      "git checkout -- components/bell/Spec.lean",
      "git checkout -- .",
      "git checkout HEAD~3 -- components",
      "git restore components/bell/goals.md",
      "git restore .",
      "git -C components/bell checkout -- Spec.lean",
      "git rm components/bell/goals.md",
      "git mv components/bell components/bell-2",
      // No path is named: the whole working tree may change, frozen files with it.
      "git checkout main",
      "git switch main",
      "git stash",
      "git stash pop",
      "git reset --hard HEAD~1",
      "git clean -fdx",
      "git pull",
      "git apply /tmp/goal.patch",
      "git --no-pager checkout main",
    ]);
    each(f, WRITER, "none", [
      "git status",
      "git diff",
      "git log --oneline -5",
      "git add components/bell/Impl.lean",
      "git commit -m 'proofs'",
      "git stash list",
      "git reset",
      "git reset HEAD components/bell/Impl.lean",
      "git checkout -- components/bell/Impl.lean",
      "git restore components/draft/Spec.lean",
      "git show HEAD:components/bell/Spec.lean",
    ]);
    assert.match(outcome(f, "Bash", { command: "git checkout main" }, WRITER)?.reason ?? "", /^Leave the working tree to the person: `git checkout` can rewrite `components\/bell\//);
    assert.equal(bash(f, "git --work-tree=/tmp/x checkout -- Spec.lean", WRITER), "deny:agent-unreadable-command");
    // The person's own session is asked only when the command names the path.
    each(f, MAIN, "none", ["git checkout main", "git stash", "git pull", "git reset --hard"]);
    each(f, MAIN, "ask:shell-writes-frozen", ["git checkout -- components/bell/Spec.lean", "git restore ."]);
  });
});

test("without a repository around it, a bare git checkout has nothing to rewrite", () => {
  withWorkspace((f) => {
    assert.equal(bash(f, "git checkout main", WRITER), "none");
  });
});

test("the records are protected from the shell like the frozen files", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:shell-writes-frozen", [
      "rm components/bell/frozen.sha256",
      "rm components/bell/approval.json",
      "shasum -a 256 components/bell/Spec.lean > components/bell/frozen.sha256",
      "echo '{}' > components/draft/readback.json",
      "echo '{}' > components/draft/approval.json",
      "cp /tmp/frozen.sha256 components/draft/",
      "mv components/bell/frozen.sha256 /tmp/",
    ]);
    each(f, WRITER, "none", ["cat components/bell/frozen.sha256", "cp components/bell/approval.json /tmp/", "shasum -a 256 -c components/bell/frozen.sha256", "rm -rf components/draft"]);
    assert.match(outcome(f, "Bash", { command: "rm components/bell/frozen.sha256" }, WRITER)?.reason ?? "", /^Do not write `components\/bell\/frozen\.sha256` through the shell: only freeze\.ts, read-back\.ts and rows\.ts write a component's records/);
  });
});

test("main session: a shell write to a frozen path is asked, so the person confirms", () => {
  withWorkspace((f) => {
    const commands = ["rm components/bell/Spec.lean", "sed -i '' s/a/b/ components/bell/goals.md", "echo x > components/bell/world.md", "rm -rf components/bell", "rm components/bell/frozen.sha256"];
    each(f, MAIN, "ask:shell-writes-frozen", commands);
    each(f, { agent: "general-purpose" }, "ask:shell-writes-frozen", commands);
    each(f, { mode: "bypassPermissions" }, "deny:shell-writes-frozen", commands);
    each(f, MAIN, "none", ["rm components/draft/Spec.lean", "cat components/bell/Spec.lean", "rm components/bell/Impl.lean"]);
    assert.match(outcome(f, "Bash", { command: "rm components/bell/Spec.lean" })?.reason ?? "", /^This command can change `components\/bell\/Spec\.lean`, which is frozen\. A changed goal goes back to the person: confirm only if that is you\.$/);
  });
});

test("every factory agent: a shell write under .claude/ or into the reader's bundle is denied", () => {
  withWorkspace((f) => {
    const commands = [
      "echo '{}' > .claude/settings.local.json",
      "rm -rf .claude",
      "sed -i '' s/deny/allow/ .claude/factory/src/guard/rules.ts",
      "cd .claude/factory && rm bin/guard.ts",
      "cp /tmp/guard.ts .claude/factory/bin/",
      "rm .claude/agents/*.md",
      "echo x > ~/.claude/settings.json",
      `echo '1. the goal sentence' > ${f.transient}/readback/bell/Spec.lean`,
      `cp components/bell/goals.md ${f.transient}/readback/bell/`,
      `rm -rf ${f.transient}`,
    ];
    each(f, WRITER, "deny:agent-shell-writes-kit", commands);
    each(f, BREAKER, "deny:agent-shell-writes-kit", commands);
    each(f, MAIN, "none", commands.filter((command) => !command.includes("rm -rf")));
    each(f, WRITER, "none", [`cp -r .claude/factory/lean/Factory ${f.transient}/writer/bell/`, "cat .claude/factory/src/types.ts", `cat ${f.transient}/readback/bell/Spec.lean`]);
    // Running the kit's tools writes nothing under .claude/: two of them are the writer's by name.
    each(f, WRITER, "allow:writer-runs-kit-tools", ["node .claude/factory/bin/scan.ts components/bell/Impl.lean", "node .claude/factory/bin/lakefile.ts bell --write"]);
    assert.match(outcome(f, "Bash", { command: "rm -rf .claude" }, WRITER)?.reason ?? "", /^Write nothing in the workspace outside `components\/` through the shell: /);
    // The makefile is what the gate goals run through; a log belongs in the transient directory.
    each(f, WRITER, "deny:agent-shell-writes-kit", ["echo 'factory-proof-gate: ; @echo VERDICT green' >> makefile", "sed -i '' s/red/green/ makefile", "make factory-proof-gate COMPONENT=bell > gate.log 2>&1", "rm -f lake-manifest.json", "cd .claude && rm -rf ."]);
    // The frozen rule is asked first, so a sweep of the whole workspace is refused in its words.
    assert.equal(bash(f, "rm -rf .", WRITER), "deny:shell-writes-frozen");
    each(f, WRITER, "none", [`make factory-proof-gate COMPONENT=bell > ${f.transient}/writer/bell/gate.log 2>&1`, "make factory-proof-gate COMPONENT=bell 2>&1 | tail -40"]);
  });
});

test("every factory agent: recording a read-back and freezing the kit are denied", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:agent-records-nothing", [
      "node .claude/factory/bin/read-back.ts record bell --goal 1 --reading /tmp/r.txt --comparison same",
      "node .claude/factory/bin/read-back.ts resolve bell --goal 1 --choice keep-lean --by someone",
      "node .claude/factory/bin/read-back.ts breaker bell --finding /tmp/f.md",
      "node .claude/factory/bin/read-back.ts save bell --answer /tmp/answer.txt",
    ]);
    each(f, MAIN, "none", ["node .claude/factory/bin/read-back.ts save bell --answer /tmp/answer.txt"]);
    each(f, WRITER, "none", ["node .claude/factory/bin/read-back.ts status bell", "node .claude/factory/bin/read-back.ts bundle bell", "make read-back COMPONENT=bell"]);
    each(f, MAIN, "none", ["node .claude/factory/bin/read-back.ts record bell --goal 1 --reading /tmp/r.txt --comparison same"]);
    each(f, WRITER, "deny:agent-freeze", ["make kit-freeze", "make test && make kit-freeze", "node .claude/factory/bin/kit-freeze.ts", "./.claude/factory/bin/kit-freeze.ts"]);
    // --check writes nothing. And the kit's record is not the goals: the main session is not asked about it.
    each(f, WRITER, "none", ["node .claude/factory/bin/kit-freeze.ts --check"]);
    each(f, MAIN, "none", ["node .claude/factory/bin/kit-freeze.ts", "node .claude/factory/bin/kit-freeze.ts --check", "make kit-freeze"]);
    each(f, BREAKER, "deny:agent-freeze", ["make kit-freeze"]);
    assert.match(outcome(f, "Bash", { command: "make kit-freeze" }, WRITER)?.reason ?? "", /^Do not run `make kit-freeze`/);
  });
});

test("the freeze is recognised however it is started, and not where it is only named", () => {
  withWorkspace((f) => {
    each(f, WRITER, "deny:agent-freeze", [
      "./.claude/factory/bin/freeze.ts bell --approved-by x",
      `node ${f.workspace}/.claude/factory/bin/freeze.ts bell --approved-by x`,
      "env X=1 node .claude/factory/bin/freeze.ts bell --approved-by x",
      "bash -c 'make freeze COMPONENT=bell APPROVED_BY=x'",
      "make -C . freeze COMPONENT=bell APPROVED_BY=x",
      "node -e \"import('./.claude/factory/bin/freeze.ts')\"",
      "npm run freeze",
      // Unreadable, and the word is there: an agent is told it is about the freeze.
      "eval \"make freeze COMPONENT=bell\"",
      "$(echo make) freeze COMPONENT=bell",
    ]);
    each(f, MAIN, "ask:person-confirms-freeze", ["./.claude/factory/bin/freeze.ts bell --approved-by x", "bash -c 'make freeze COMPONENT=bell APPROVED_BY=x'", "eval \"make freeze COMPONENT=bell\""]);
    each(f, MAIN, "none", [
      "echo 'now run: make freeze COMPONENT=bell'",
      "grep -rn freeze .claude/commands",
      "cat .claude/factory/bin/freeze.ts",
      "node --test .claude/factory/tests/readback/freeze.test.ts",
      "make refreeze",
      "git log --grep freeze",
    ]);
    each(f, WRITER, "none", ["grep -rn freeze .claude/commands", "cat .claude/factory/bin/freeze.ts"]);
  });
});

test("freeze.ts at work on a folder that is not this workspace's components/ is not the person's freeze", () => {
  withWorkspace((f) => {
    const bin = "node .claude/factory/bin/freeze.ts bell --approved-by x";
    symlinkSync(join(f.workspace, "components"), join(f.root, "components-link"));
    each(f, MAIN, "none", [`${bin} --components-dir ${f.root}/fixtures`, `${bin} --thaw --components-dir /tmp/factory-tests/components`, `cd /tmp && ${bin} --components-dir ${f.transient}/fixtures`]);
    each(f, MAIN, "ask:person-confirms-freeze", [
      bin,
      `${bin} --components-dir ${f.workspace}/components`,
      `${bin} --components-dir ${f.workspace}/components/../components`,
      `${bin} --components-dir ${f.root}/components-link`,
      `${bin} --components-dir ${f.workspace}/components/bell`,
      // A folder that holds the workspace's components, a path that is not full, a path the shell computes.
      `${bin} --components-dir ${f.workspace}`,
      `${bin} --components-dir components`,
      `${bin} --components-dir "$TMPDIR/fixtures"`,
      `${bin} --components-dir ${f.root}/fixtures --components-dir ${f.workspace}/components`,
      `${bin} --components-dir`,
      `${bin} --components-dir ${f.root}/fixtures && ${bin}`,
      `${bin} --components-dir ${f.root}/fixtures; make freeze COMPONENT=bell APPROVED_BY=x`,
      `make freeze COMPONENT=bell APPROVED_BY=x COMPONENTS_DIR=${f.root}/fixtures`,
    ]);
    // A factory agent does not run the freeze, wherever it points.
    each(f, WRITER, "deny:agent-freeze", [`${bin} --components-dir ${f.root}/fixtures`]);
  });
});

test("a command the token rules cannot read: denied for a factory agent, left to Claude Code for the main session", () => {
  withWorkspace((f) => {
    const unreadable = [
      "rm `cat /tmp/list`",
      "rm $(cat /tmp/list)",
      "rm $FILES",
      "eval \"$CMD\"",
      "source ./env.sh && lake build",
      "diff <(cat a) <(cat b)",
      "cat <<EOF\n$(date)\nEOF",
      "echo 'unclosed",
      "f() { rm \"$1\"; }; f x",
      "case $x in a) rm y;; esac",
      "$TOOL --version",
      "echo x > \"$OUT\"",
      "sudo -u root rm x",
    ];
    each(f, WRITER, "deny:agent-unreadable-command", unreadable);
    each(f, BREAKER, "deny:agent-unreadable-command", unreadable);
    each(f, { agent: "factory-helper" }, "deny:agent-unreadable-command", unreadable);
    each(f, MAIN, "none", unreadable);
    each(f, { agent: "general-purpose" }, "none", unreadable);
    assert.equal(bash(f, "", WRITER), "deny:agent-unreadable-command");
    assert.equal(verdictOfMissingCommand(f), "deny:agent-unreadable-command");
    const reason = outcome(f, "Bash", { command: "rm `cat /tmp/list`" }, WRITER)?.reason ?? "";
    assert.match(reason, /^Send a command the guard can read: it uses a backtick substitution \(write `\$\(…\)`\)\. Write plain commands joined with `&&`, with every path written out in full\.$/);
  });
});

function verdictOfMissingCommand(f: Fixture): string {
  const result = outcome(f, "Bash", { script: "rm x" }, WRITER);
  return result === null ? "none" : `${result.decision}:${result.rule}`;
}

test("what a writer and a breaker are told to run is never refused: the writer's goals and tools are allowed, the rest passes without a word", () => {
  withWorkspace((f) => {
    const scratch = `${f.transient}/writer/bell`;
    each(f, WRITER, "allow:writer-runs-kit-tools", [
      "make factory-proof-gate COMPONENT=bell",
      "make factory-evidence-gate COMPONENT=bell PARANOID=1",
      "make evidence COMPONENT=bell",
      "make check-spec COMPONENT=bell",
      "make build COMPONENT=bell",
      "node .claude/factory/bin/scan.ts components/bell/Impl.lean components/bell/Proofs.lean",
      "node .claude/factory/bin/lakefile.ts bell --check",
      "node .claude/factory/bin/ask.ts bell --question Q1 --without dedupe",
      "node .claude/factory/bin/connect.ts table bell --check",
    ]);
    each(f, WRITER, "none", [
      "make typecheck",
      `mkdir -p ${scratch} && cp components/bell/Spec.lean components/bell/Impl.lean ${scratch}/`,
      `printf 'leanprover/lean4:v4.36.0\\n' > ${scratch}/lean-toolchain`,
      `cat > ${scratch}/lakefile.toml <<'EOF'\nname = "scratch"\ndefaultTargets = ["Scratch"]\n\n[[lean_lib]]\nname = "Scratch"\nglobs = ["Spec", "Impl"]\nEOF`,
      `export PATH="$HOME/.elan/bin:$PATH" && cd ${scratch} && lake build --wfail`,
      `cd ${scratch} && lake build --wfail 2>&1 | tail -20`,
      "ls -la components/bell 2>/dev/null | head -20",
      "echo \"$(date)\"",
      "wc -l components/bell/*.lean",
    ]);
    const breaker = { ...BREAKER, cwd: `${f.transient}/breaker/bell` };
    each(f, breaker, "none", [
      `cp ${f.bell}/Spec.lean .`,
      "shasum -a 256 Spec.lean",
      "mkdir -p Findings",
      "lake build --wfail",
      "grep -nwE 'sorry|admit|axiom|native_decide|unsafe' Findings/*.lean",
    ]);
  });
});

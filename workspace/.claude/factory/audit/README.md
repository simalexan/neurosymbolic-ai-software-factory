# The auditor

A stand-alone Lean program that reads **compiled** Lean modules as data and answers one request
from the gate: do these theorems exist, with exactly these statements, resting only on these
axioms, in a closed world of listed modules that the kernel accepts a second time?

It is the Lake package `auditor` (Lean 4.36.0, core Lean only). It does not depend on the kit
library in `../lean`, and nothing in it depends on an absolute path.

## What is claimed, and under which assumptions

For every line the auditor prints with `"ok": true`, the property the table in
[Check ids](#check-ids) gives for that id holds **of the `.olean` files it loaded**.

Assumptions, all of them outside the auditor:

1. The `.olean` files were compiled from the sources the gate hashed. The auditor cannot see
   sources. The gate must build into an empty folder itself, and a build runs the component's
   elaboration-time code (see [What the auditor does not see](#what-the-auditor-does-not-see)).
2. The toolchain under `LEAN_SYSROOT` is the real Lean 4.36.0. Toolchain modules are trusted and
   never re-checked.
3. The request says what the person approved. Names reach the auditor only through the request.
4. Lean's kernel is sound. `replay` uses the same kernel that compiled the files; the independent
   kernels are a separate step of the gate.

## The trusted core

Small, and all in this folder:

| Part | File | Why it is trusted |
| :-- | :-- | :-- |
| Lean's loader, `importModules (loadExts := false)`, called from `Auditor/Load.lean` | toolchain | maps the files, runs no initializer, elaborates nothing |
| Lean's kernel, through `Kernel.Environment.replay` | toolchain | re-checks every declaration |
| The request parser | `Auditor/Request.lean` | the only way a name gets in |
| The walk over constants (axioms, closure) | `Auditor/Walk.lean` | about 100 lines, no recursion, no `Lean.collectAxioms` |
| The comparison of statements | `Auditor/Obligations.lean` | `sameTerm`: constants, applications, bound variables, nothing else |
| The shapes of Lean's own helpers | `Auditor/Helpers.lean` | decides what `flags` waves through |
| The table allow-list | `Auditor/Tables.lean` | decides what `tables` waves through |

`Lean.collectAxioms` and `#print axioms` are not used: in this toolchain they answer for imported
constants from a table stored in each `.olean`, which a module can forge, and they answer "no
axioms" for a constant that does not exist.

## How to run it

The gate copies this folder (`lakefile.toml`, `Main.lean`, `Auditor/*.lean`; nothing else is
needed, in particular no `.lake/` and no `lake-manifest.json`) into its own temp tree, builds it
there, and runs it over the tree where it compiled the component.

The auditor needs two things from its environment, and nothing else:

| Variable | Must hold |
| :-- | :-- |
| `LEAN_SYSROOT` | the toolchain folder: what `lean --print-prefix` prints, the folder that has `lib/lean/Init.olean` |
| `LEAN_PATH` | the folder(s) with the compiled component modules **and** the compiled kit modules, colon separated, for example `<build tree>/.lake/build/lib/lean` |

The working directory is free. The request path and relative `LEAN_PATH` entries are resolved
against it. No file is written. The auditor must be built by the toolchain it audits: it compares
the commit in the toolchain's `Init.olean` with its own and stops with exit 2 on a mismatch.

### Native executable (recommended for the gate)

```sh
# once per gate run, in the temp copy of this folder, under the hermetic environment of the build
elan run leanprover/lean4:v4.36.0 lake build auditor --wfail --keep-toolchain --no-ansi

# then, from any folder
env -i LEAN_SYSROOT="$TOOLCHAIN" LEAN_PATH="$BUILD/.lake/build/lib/lean" \
  "$AUDIT/.lake/build/bin/auditor" request.json
```

`$TOOLCHAIN` is the output of `elan run leanprover/lean4:v4.36.0 lean --print-prefix`.
Nothing on `LEAN_PATH` is ever code to the native auditor; it is read as data only. That is the
reason to prefer it.

### Under `lake env`

From a Lake package folder whose build holds the modules, `lake env` sets both variables:

```sh
cd "$BUILD" && elan run leanprover/lean4:v4.36.0 lake env "$AUDIT/.lake/build/bin/auditor" request.json
```

This evaluates the Lake configuration of `$BUILD`, so use it only where the gate wrote that
lakefile itself. Without a `lake-manifest.json` in `$BUILD`, `lake env` creates one.

### Interpreted

```sh
# once: compile the auditor's own modules, no linking
elan run leanprover/lean4:v4.36.0 lake build Auditor --wfail --keep-toolchain --no-ansi

env -i LEAN_SYSROOT="$TOOLCHAIN" LEAN_PATH="$AUDIT/.lake/build/lib/lean:$BUILD/.lake/build/lib/lean" \
  "$TOOLCHAIN/bin/lean" --run "$AUDIT/Main.lean" request.json
```

Same lines, same exit codes (a test compares the bytes). The auditor's own folder must come
**first** on `LEAN_PATH`: here `lean` does execute the modules named `Auditor.*` that it finds
there, so a component folder in front of it could supply its own.

### How long it takes

Measured on one arm64 Mac; treat them as orders of magnitude.

| Step | Time |
| :-- | :-- |
| `lake build auditor` in a fresh tree (44 jobs, 107 MB binary) | 3 to 5 s |
| `lake build Auditor` in a fresh tree (28 jobs, no linking) | about 2 s |
| native run, small component (6 modules, 674 modules loaded) | about 0.7 s; about 2 s the first time a freshly linked binary starts on macOS |
| native run, component that imports `Std` (1176 modules loaded, 1762 constants) | about 1.3 s |
| interpreted run, small component | 1.2 to 2 s |
| native run over a certificate with 5003 states and 30 018 transitions | about 7 s, 2.3 GB resident |

For one audit per gate run the interpreted way is the shorter one end to end (about 4 s against
about 6 s); the native way is the one where nothing on `LEAN_PATH` can run.

`replay` repeats the kernel's work, so a certificate costs here about what it cost to compile, in
time and in memory.

## The request

One JSON file. The parser is strict: an unknown key anywhere, a duplicate key, a duplicate entry
in a list, or a wrong JSON type is an error (exit 2), never something to guess about.

```json
{
  "componentModules": ["Spec", "Bridge", "Impl", "Proofs", "Verdict", "Wrong"],
  "frozenModules": ["Spec"],
  "kitModulePrefix": "Factory",
  "allowedAxioms": ["propext", "Classical.choice", "Quot.sound"],
  "obligations": [
    { "id": "top", "theorem": "Verdict.goals_hold", "type": { "app": ["Spec.Goals", "Impl.handler"] } },
    { "id": "goal-false:1", "theorem": "Verdict.goal1_false", "optional": true,
      "type": { "app": ["Factory.FalseAsWritten", "Spec.Handler", "Spec.Goal1"] } },
    { "id": "wrong:noDedupe", "theorem": "Wrong.noDedupe_breaks_goal1",
      "type": { "not": { "app": ["Spec.Goal1", "Wrong.noDedupe"] } } },
    { "id": "bridge", "theorem": "Bridge.holds", "type": "Spec.Bridge" }
  ],
  "specConstants": ["Spec.Handler", "Spec.Goals", "Spec.Goal1", "Spec.Bridge"],
  "declaredIn": [{ "constant": "Model.machine", "module": "Model" }],
  "conjunction": { "of": "Spec.Goals", "parts": ["Spec.Goal1"] },
  "docs": ["Spec.Goal1"],
  "importRules": [{ "module": "Bridge", "mayImport": ["Spec"] }]
}
```

(The example mixes the two gates to show every field: the proof gate sends no `declaredIn`, and
the evidence gate sends no `specConstants` and no `conjunction`.)

| Field | Required | Meaning |
| :-- | :-- | :-- |
| `componentModules` | yes, at least one | Every module of the component: frozen, written and generated. None may lie under `kitModulePrefix` or under the roots `Init`, `Std`, `Lean`, `Lake`. These are the modules the auditor loads; everything else comes in through their imports. |
| `frozenModules` | yes, may be empty | The component modules whose sources are frozen by hash. Must be a subset of `componentModules`. |
| `kitModulePrefix` | yes | Modules whose name is this name or lies under it are the kit library (`Factory`). |
| `allowedAxioms` | yes, may be empty | The axioms a theorem may rest on. Each must also be declared in the toolchain. |
| `obligations` | yes, at least one | See below. Ids must be unique. |
| `specConstants` | no, default `[]` | Constants that must be declared in a frozen module with a meaning that stays inside frozen, kit and toolchain modules. Kit constants do not belong here. |
| `declaredIn` | no, default `[]` | Per constant (each at most once): the module that must declare it, as `{"constant": name, "module": name}`. For constants of written modules that a statement names and that are the claim itself, such as the model's state, event, machine and predicates, which must be written in `Model`. A module that was not compiled declares nothing, so the line of each such constant fails. |
| `conjunction` | no, default none (`null` is accepted) | `of` must be exactly the conjunction of `parts` (at least one), in order. |
| `docs` | no, default `[]` | Constants whose doc string is reported. |
| `importRules` | no, default `[]` | Per module (a component module, at most one rule each): the component modules it may reach through imports, directly or not. Kit and toolchain modules are always allowed. |

An obligation:

| Key | Required | Meaning |
| :-- | :-- | :-- |
| `id` | yes | Letters, digits and `_ . : -`, at most 200 characters. It becomes part of the check id. |
| `theorem` | yes | The name of the theorem. |
| `type` | yes | The statement it must have, as a type expression. |
| `optional` | no, default `false` | When `true` the theorem may be absent. If it is present it is checked in full. |
| `module` | no | The one component module that must declare the theorem. Without it any component module may. The evidence gate names, for `Certs.Q1_all.answer_no`, the module `Certs.Q1_all`, so that an answer is in the file its name points to. |

A type expression is one of

- a constant name, `"Spec.Bridge"`;
- `{"app": [function, argument, …]}`, a function applied to one or more arguments, each a type
  expression: `{"app": ["Factory.Machine.Never", "Model.State", "Model.Event", "Model.machine", "Model.Q1"]}`;
- `{"not": expression}`, which is `Not` applied to the expression.

It stands for the term built from those constants **without universe arguments**, applied in
order. Nesting is limited to 32 levels.

A statement is compared by the names of its constants, so each name has to be the constant the
request takes it for. Three kinds of name are held to where they are declared, by the
`obligation` check itself:

- a constant under `kitModulePrefix` (`Factory.Machine.Never`, `Factory.FalseAsWritten`) must be
  declared in a kit module. Without this a component that does not import the kit can declare a
  constant of that name in a proof file and prove a statement that only reads like the kit's;
- the `Not` of a `{"not": …}` must be declared in the toolchain. A component with no `Init` in
  reach (`prelude`) can declare its own;
- constants of frozen modules are held by `specConstants`, and constants of written modules by
  `declaredIn`, where the request says so. A written constant the request does not place
  (`Impl.handler`) is the claim itself and may be declared in any component module.

Names are plain dotted identifiers: components separated by `.`, each starting with a letter or
`_` and continuing with letters, digits, `_`, `'`, `!`, `?` (Lean's own identifier characters,
so `Spec.Goals'` and `Spec.Goalα` are fine). Guillemets (`«…»`), numeric components, empty
components, spaces and names longer than 400 characters are refused with a message that quotes
the name. A private theorem therefore cannot be an obligation.

## The output

One JSON object per line on stdout, keys in this order and no others:

```json
{"id":"obligation:top","ok":true,"detail":"theorem Verdict.goals_hold : Spec.Goals Impl.handler; axioms: Quot.sound, propext; 1542 constants walked"}
```

A failing check never stops the others. `detail` is plain text for a person, cut at 1500
characters; it holds no absolute path, no time and no process id, and the same files give the
same bytes (tested across two temp trees). Only for `doc:<constant>` is `detail` meant to be
read by a program: when `ok` is true it is the doc string, word for word.

The lines come in a fixed order, and which lines come depends on the request alone:

1. `request`
2. `load`
3. one `obligation:<id>` per obligation, in request order (`obligation-absent:<id>` instead, for an
   optional obligation whose theorem is not declared)
4. one `spec:<constant>` per entry of `specConstants`
5. one `declared:<constant>` per entry of `declaredIn`
6. `conjunction`, if the request has one
7. one `doc:<constant>` per entry of `docs`
8. `imports`, `closed-world`, `replay`, `flags`, `tables`

If `request` or `load` fails, nothing follows it. The gate should compare the ids it receives
with the ids it expects: a crash leaves the list short.

### Exit codes

| Code | Meaning |
| :-- | :-- |
| 0 | Every line is ok. |
| 1 | At least one check failed. Every check still ran and printed its line. |
| 2 | The audit could not run: wrong arguments, a request that cannot be read or is malformed (`request` line), or compiled modules that are missing, written by another Lean, or cannot be loaded together (`load` line). |
| anything else | Treat as "could not run". A `.olean` cut off behind its header can crash the loader (exit 139, no further line). |

Never infer a pass from the last line; use the exit code and the full list of ids.

### Check ids

| Id | It is ok when |
| :-- | :-- |
| `request` | The request file was read and parsed. Always the first line. |
| `load` | Every component module has a `.olean` on `LEAN_PATH` whose first 80 bytes (marker, format, Lean version, commit) equal those of the toolchain's `Init.olean`, the toolchain's commit is the auditor's own, and the modules and everything they import load together. |
| `obligation:<id>` | The constant exists; it is a theorem; it has no universe parameters; it is declared in a component module, and in exactly the obligation's `module` when it names one; its type, with `mdata` removed, is structurally the expected term (same constants, same order, no universe arguments, nothing else); every constant under `kitModulePrefix` that the expected type names is declared in a kit module, and when the expected type holds a negation, `Not` is declared in the toolchain; every axiom reachable from it through types and values is in `allowedAxioms` and declared in the toolchain; no constant it reaches is missing, unsafe or partial. |
| `obligation-absent:<id>` | Always ok. Printed **instead of** `obligation:<id>` when an optional theorem is not declared. It has its own id so that reading `ok` alone never counts an absent theorem as proven. |
| `spec:<constant>` | The constant is declared in a frozen module, and every constant its meaning depends on (types and values, constructors of inductive types, followed through frozen and kit modules) is declared in a frozen module, a kit module or the toolchain. |
| `declared:<constant>` | The constant exists and is declared in exactly the module the request names for it. |
| `conjunction` | `of` is a plain definition without universe parameters whose value is exactly `fun x => p₁ x ∧ (p₂ x ∧ … pₙ x)` for the `parts` in order (just `fun x => p₁ x` for one part), and with two or more parts `And` is declared in the toolchain. |
| `doc:<constant>` | With **only the frozen modules** loaded (a second load; if they import a written module every `doc:` line fails), the constant exists, is declared in a frozen module and has a doc string. `detail` is that string. |
| `imports` | Every loaded module is a listed component module, a kit module, or has root `Init` or `Std`; no frozen module reaches a written module through imports; every import rule holds. |
| `closed-world` | Every loaded module whose `.olean` lies outside `$LEAN_SYSROOT/lib/lean` (by real path) is a listed component module or a kit module, and no component or kit module lies inside it. |
| `replay` | Starting from the toolchain modules alone, Lean's kernel accepts again every constant declared in any other loaded module: component and kit. Unsafe and partial constants are left out (the kernel does not check them; `flags` reports them). |
| `flags` | No constant declared in a component module that is not frozen is an axiom, an opaque constant, unsafe, partial, carries `implemented_by` or `extern`, is an initializer, or has a name ending in `_unsafe_rec`; except the helpers Lean generates, recognised by exact shape. |
| `tables` | No component module that is not frozen carries a non-empty extension table outside the allow-list, and none was compiled with the module system. |

`imports` judges by name and by who imports whom; `closed-world` judges by where the compiled file
lies. An unlisted module fails both; `import Lean` fails `imports` only.

`flags` and `tables` mean something only together with a green `imports`. Both read what a module
recorded about itself, and a file with the elaborator's API (anything under `Lean`) can rewrite
that record: one of the scouts' cheat modules replaces its whole environment and leaves no trace
of the command it defined. `Init` and `Std` give no such access, and `imports` allows nothing else.

### `flags`: what counts as a helper Lean generated

Honest code is full of constants a naive check would flag. They are let through only when their
whole shape is the one Lean produces:

- `T.ctorIdx` and `T.ctorIdx._impl`, for an inductive type `T` with two or more constructors
  declared in the same module: `T.ctorIdx` is a safe definition of type `… → T … → Nat` whose value
  is `T.casesOn` returning the literals `0, 1, …` in constructor order and whose `implemented_by`
  is `T.ctorIdx._impl`; `T.ctorIdx._impl` is unsafe, has the same type, and its value is
  `getObjTagNat` of its last argument.
- `f._unsafe_rec`, of safety "partial", beside a safe definition `f` of the same type in the same
  module.

Names are not enough, and two fixtures show why. With `set_option genCtorIdx false` a file can
write its own `T.ctorIdx` and `T.ctorIdx._impl` (`forged-ctor-index`). And Lean's code generator
looks for `f._unsafe_rec` before `f`, whoever declared it: a hand-written, perfectly safe
`def f._unsafe_rec` is what the compiled program runs in place of `f`, with no attribute, no
`unsafe` and no extension table (`reserved-helper-name`; in that fixture the proven handler rings
once and the compiled one rings on every press). So any constant named `…._unsafe_rec` that is
not the generated one is flagged.

### `tables`: the allow-list

Each `.olean` stores, per environment extension, the entries its module added. The names of the
non-empty tables show what a file did however its source spelled it. The allow-list
(`allowedTables` in `Auditor/Tables.lean`, 66 names) holds bookkeeping and hints for the
elaborator of later modules; anything else fails, by name. Three tables are allowed on a condition:

| Table | Allowed when |
| :-- | :-- |
| `Lean.Compiler.implementedByAttr` | it has exactly as many entries as the module has recognised `T.ctorIdx` helpers |
| `Lean.metaExt` | it has exactly as many entries as the module has syntax objects of default tactics (`x._auto_N`, `x._autoParam` of type `Lean.Syntax`), as produced by `(h : p := by decide)` |
| `Lean.noncomputableExt` | the module is a certificate module: its name is `Certs.<something>` |

What fails, for example: `Lean.Parser.parserExtension`, `Lean.Elab.macroAttribute` and the
elaborator tables (macro, syntax, notation, even local ones), `Lean.externAttr`,
`Lean.Compiler.CSimp.ext`, `Lean.exportAttr`, `Lean.regularInitAttr`, `Lean.builtinInitAttr`,
`Lean.aliasExtension`, and any table of a later toolchain that is not on the list.

The list is calibrated, not guessed: the test fixture `honest-range` (structures, enumerations,
nested, mutual and indexed inductive types, derived `DecidableEq`/`Repr`/`BEq`/`Hashable`/`Ord`
on small and large types, classes and instances, structural, well-founded, mutual and nested
recursion, `partial_fixpoint`, default tactics, the usual proof tactics and attributes,
`import Std`, `noncomputable` data in a `Certs.` module) produces exactly the 66 names plus the
three conditional ones, and a test fails in both directions: if honest code produces a table that
is not allowed, and if a name is allowed that honest code does not produce.

To see the tables of a build, for a new toolchain or a new honest construct:

```sh
auditor --tables request.json
```

prints `{"allowed": name}` for each allow-listed table, `{"conditional": name}` for the three
above, and `{"module": m, "table": name, "entries": n}` for every non-empty table of every
written module, after the `request` and `load` lines. It runs no check and is not part of a
verdict. Adding a name to the list is a change to the kit: say in the source why the table is
harmless, extend `honest-range` so that it produces it, and freeze the kit again.

## Notes for the gate

- The ids to expect are a function of the request (the list above). Compare the ids received with
  the ids expected, and treat every exit code other than 0 as red.
- A goal is proven when `obligation:goal:<n>` is ok. To learn whether it was shown false as
  written, send `goal-false:<n>` with `"optional": true`: the line is `obligation:goal-false:<n>`
  (checked in full) when the theorem exists and `obligation-absent:goal-false:<n>` when it does not.
- For a certificate module, send both `answer_no` and `answer_yes` as optional obligations. The
  answer is checked when exactly one of the two `obligation:` lines is there and ok; two
  `obligation-absent:` lines mean nothing was checked.
- List in `specConstants` every constant of a frozen module that an expected type names, and none
  of the kit's: a kit constant is held to the kit by the `obligation` check. The constants of
  written modules that expected types name (`Impl.handler`, `Wrong.noDedupe`) are the claim
  itself. Where the file a person reads fixes which module must declare them, as `Model` does for
  the model's state, event, machines and predicates, list them in `declaredIn`.
- Certificate data must sit in the `Certs.` modules: a `noncomputable def` in `Model` fails `tables`.
- `leanchecker` and the independent kernels stay separate steps. `replay` here and `leanchecker`
  overlap on purpose and differ in one case, described below.

## What the auditor does not see

Plainly, so that nobody reads more into a green line than it says.

- **Whether the `.olean` files came from the frozen sources.** That rests on the gate building
  into an empty folder from the files it hashed. Code that runs during that build (`#eval`, an
  initializer) leaves no trace in an `.olean` and can write to the build folder. The scan bans
  those constructs; the auditor cannot detect that they ran.
- **Frozen modules are not looked at by `flags` and `tables`.** The person approved them and the
  scan covers their text. An axiom in a frozen module still fails every obligation that rests
  on it, because it is not on the allow-list.
- **Kit modules are not looked at by `flags`, `tables` and `spec`.** They are frozen by the kit's
  own hash. They are replayed.
- **`replay` is Lean's own kernel**, the one that compiled the files. It catches declarations
  the kernel never saw; it does not protect against a bug in that kernel.
- **A theorem declared by two modules.** Lean generates lemmas such as `f.eq_1` on demand, in
  whichever module first needs them, so two sibling modules may both declare one, with different
  proofs, and Lean keeps whichever it loaded last. For a name the toolchain declares too, every
  check reads the toolchain's declaration, whatever the order of loading (tested in both orders);
  the component's own copy goes to the kernel, which lets it pass only as a theorem with the very
  same statement and does not look at its proof. For a name only component or kit modules
  declare, the checks read the version the environment keeps and `replay` checks that version;
  the other copy is checked by `leanchecker`, which goes module by module.
- **Whether the implementation is code that can run and ship.** `flags` and `tables` reject the
  known ways to make compiled code differ from the definition. They are a list of known ways, not
  a proof that there is no other. The tie to production code is step 13 of the process.
- **A weak or vacuous goal.** The auditor checks that the statement is the approved one, not that
  the approved one says enough.
- **A malformed `.olean`.** The header is checked before loading; a file damaged further in can
  crash the process. A crafted `.olean` was not explored.
- **Files compiled with the module system** (`module` at the top) fail `tables` on purpose: the
  check was calibrated on plain files only.
- **Linux and other toolchains were not tried.** Paths are compared with `/` as separator. A
  mismatch between the auditor and the toolchain is detected from the header bytes; the detection
  was tested by altering a file, not with a second toolchain.

## Tests

`../tests/lean/audit/`: `honest.test.ts`, `cheats.test.ts`, `request.test.ts`, the helper
`harness.ts`, and the fixture sources in `fixtures/`. Each fixture is the honest component with a
few files replaced, compiled in its own fresh temp folder under the hermetic recipe, then audited.
Every cheat must fail on the check meant for it, and the tests pin the complete set of failing ids.

Three fixtures are about names that only look right: `lookalike-kit` (a `Factory.FalseAsWritten`
declared in a proof file), `prelude-lookalikes` (a component without `Init` that declares its own
`Not`, `And` and `propext`; this is also the test of "an allowed axiom must be the toolchain's")
and `machine-in-certificate` (a machine declared in a certificate file under the model's
namespace). The request's TypeScript type is `AuditRequest` in `../src/types.ts`.

```sh
cd workspace && node .claude/factory/bin/run-tests.ts .claude/factory tests/lean/audit
```

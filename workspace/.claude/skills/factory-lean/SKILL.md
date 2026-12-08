---
name: factory-lean
description: Lean 4.36.0 as the factory's gate takes it - the tactics that pass the gate's scan and audit, in the order to try them, and the pitfalls that fail a build or an audit. Read before writing or repairing a proof, a wrong version, a model or a breaker finding.
user-invocable: false
---

# Lean 4.36.0 in the factory

Core Lean and `Std` only: there is no Mathlib. Lean 4.36.0 is newer than you remember. Check a
name or a tactic by writing it and building, and read the toolchain's `src/lean/` folder under
`~/.elan/toolchains/` before you trust memory. Open every file you write with
`set_option autoImplicit false`, directly after the imports.

## A tactic ladder

Try them in this order. Each one is in Lean 4.36.0, compiles in the kit's audit fixture
`.claude/factory/tests/lean/audit/fixtures/honest-range/Tactics.lean` and the files beside it,
passes the scan, and leaves no axiom outside `propext`, `Classical.choice` and `Quot.sound`.

| Tactic | Closes | Note |
| :-- | :-- | :-- |
| `decide` | a closed claim: one concrete history, a finite enumeration | refuses a statement that still holds a variable; ran out of recursion depth at 400 calls |
| `decide +kernel` | the same claim, larger | handled 400 calls; adds no axiom |
| `omega` | linear arithmetic over `Nat` and `Int`, from the hypotheses | when it fails it prints `omega could not prove the goal:` and `a possible counterexample may satisfy the constraints`, with the values: read them before you push on |
| `grind` | equalities and case splits that follow from the hypotheses | `grind [lemma]` adds a fact |
| `simp +arith` | arithmetic after rewriting | a `simp` argument that is not used is a warning, and so a failed build |
| `decide_cbv` | a closed claim about a recursive function `decide` evaluates too slowly | |
| `fun_induction f x` | a claim about a recursive function, by its own recursion | `fun_induction f x <;> omega` closes many |

**Never `native_decide`, `decide +native` or `bv_decide`.** Each leaves an axiom named after the
theorem, and the gate allows exactly the three above. Never a `sorry` or an `admit`, not even for
a moment.

## Pitfalls, each one found by an experiment

- **A warning is an error.** The developer build and the gate build with warnings as errors:
  `FAIL build 1 warning; first: Impl.lean:33:8: warning: This simp argument is unused: Nat.add_comm`.
  Remove the argument, or use the lemma the warning names.
- **State a `Verdict`, `Wrong` or `Check` theorem with `¬` and constants only.** The audit compares the
  compiled type with the expected expression exactly. Lean accepts these four and the audit
  refuses them: `→ False` in place of `¬`, a term written out in place of its constant
  (`¬ Spec.Goal1 (Impl.handlerWithout [.dedupe])`), an alias for `Spec.Goals`, and the
  conjunction spelled out.
- **Write every constant by its full name.** Without `autoImplicit` switched off, a mistyped name
  in a statement becomes a variable, with no "unknown identifier" error.
- **Structural recursion only, in anything a goal mentions and anything `decide` must run.**
  `termination_by`, `decreasing_by` and `Std.HashMap` get stuck inside `decide`. Recurse on the
  list of calls, pass fuel, and look things up in an association list (`List.lookup`).
- **`decide` cannot refute a goal as a whole**, because the goal speaks about every world. Hand
  the goal one concrete history and decide the closed instance. With a check in `Check.lean`,
  the term `Factory.not_of_check Check.goalN …` does that in one line, with the world and two
  `by decide +kernel`; the probe prints it with the history filled in.
- **A `Check.goalN` proof goes both ways**, and each way needs the goal's own measure rewritten
  as a function of `Factory.answers h.step s cs`: prove that lemma by
  `induction cs generalizing s` with `simp [<the goal's function>, Factory.answers, ih]`. Then
  `Factory.answers_take` (the answers to the first k calls are the first k answers) and
  `Factory.mem_listsUpTo` (for `worlds_complete`) are in the kit, with their proofs, in
  `Factory/Histories.lean`.
- **A check is a `Bool` that `decide +kernel` can run on one history.** Write it from `&&`, `||`,
  `==`, `decide (a ≤ b)` and structural recursion over the list of answers: the rows and the probe
  close every row's proof by evaluating it in the kernel.
- **`decide` refuses a statement that still holds a variable**, such as the handler in a proof
  about any handler. Reduce the claim to closed terms first (`show`), or take cases.
- **`∀ c : Call` over your own enumeration is not decidable** in core Lean. Prove a single-call
  claim with `intro s c; cases s <;> cases c <;> decide`.
- **No `String` in a model state**, and no function, proof, `Array` or `HashMap` field. States
  are enumerations and small records of enumerations, `Bool` and `Nat`, `deriving DecidableEq`.
  One comparison of two short strings costs the kernel about a millisecond, on every transition.
- **A question is an `abbrev`**, not a `def`, so that Lean finds the instance that decides it.
- **A doc comment sits directly before a declaration.** Lean refuses one anywhere else.
- **A `by decide` over every row of a table with more than about 100 rows** needs
  `set_option maxRecDepth <n> in` directly above the theorem.
- **What the scan refuses in a file you write**, among others: `variable`, `universe`, `export`,
  `noncomputable`, `opaque`, `panic!`, `macro`, `syntax`, `notation`, every command that starts
  with `#`, a `#` glued to a name (write `BitVec.ofNat w 0`, not `0#w`), a `(config := …)` on a
  tactic (write flags, `decide +kernel`), a `{` in a plain string (write `\x7b`), the bare names
  `stop`, `admit`, `impossible` and `native`, a declaration under the names `Spec` or `Factory`,
  and every `set_option` but `autoImplicit false` and four numeric limits (`maxRecDepth`,
  `maxHeartbeats`, `synthInstance.maxHeartbeats`, `synthInstance.maxSize`). Its message says what
  to write instead: remove the construct, never reword around it.

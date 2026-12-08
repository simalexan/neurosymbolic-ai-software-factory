# A software factory where Lean is the judge

Dec 6, 2026 · @Aleksandar

## How the factory works

An LLM writes the Lean goals, the code, the proofs and the tools. A person approves the goals once, in plain words, and Lean decides when the work is done.

After approval no agent can change the goals, and no agent's opinion counts as a pass. Tests sample cases, but this factory checks every case its model allows and names what the model leaves out.

Most steps below ran on a Stripe payment webhook. Each one ends with what that run produced, or what is still missing.

A failed proof goes back to the writer agent, and a reading that differs goes back to the Lean goals. A weak goal or a model gap found by the tools goes back to the person.

## Who owns what

Only Lean and the gate script decide pass or fail.

| Role | Owns | Never does |
| --- | --- | --- |
| Person | The goals and the assumptions about the outside world | Needs to read Lean |
| Writer agents (LLM) | Lean goals, code, proofs, wrong versions, tools | Edits a frozen goal or declares a pass |
| Reader agent (fresh LLM) | Turning Lean goals back into English | Sees the person's wording |
| Lean | Checking every step of every proof | Runs the code |
| Gate script | Hashes, banned words, axioms, the verdict | Makes a judgement call |

## Step 0. Choose what deserves a proof

Prove two to five promises per component, the ones where a mistake costs money, safety or trust.

- Good fits: state machines, money, permissions, limits, events that arrive twice or out of order.
- Poor fits: judgement calls, wording and layout. They keep ordinary tests and review.
- Payments: never fulfil an order twice, mark it paid only on a genuine success, and agree with Stripe once every event has arrived.

## Phase 1. Decide what must be true

The person approves the goals in this phase and never needs to read Lean.

### Step 1. Write the goals in plain words. Person.

- Numbered, one sentence each, kept word for word. Each sentence becomes the comment above its Lean goal.
- Payments: "A paid order is fulfilled exactly once and an unpaid order never, whatever arrives, in whatever order, however many times."

### Step 2. Write down the outside world. Person, with an agent drafting.

- List every dependency and what it promises: what it sends, how often, in what order, what can fail.
- Each promise becomes an `Assumption:` line in Lean. Together they are the trust list.
- Payments: Stripe repeats and reorders events, anyone can send a forged call, the signature check is sound, and one call reads and writes the order atomically.

### Step 3. Translate each goal into Lean. Writer agent.

- Each goal is a statement about any implementation, written before the code exists.
- Feature goals cover every sequence of calls from the start. Sub-goals cover a single call.
- Payments: `Spec.lean`, 208 lines with three goals and the model of Stripe.

### Step 4. Read the goals back, then try to break them. A fresh reader agent, then a breaker agent.

- The reader sees only the Lean and writes what it guarantees. Each reading is compared with the person's sentence: same, narrower, a different property, or empty.
- The breaker looks for inputs that make a goal false for any code, and for goals no wrong code could fail. A typical find: a key built by joining two ids collides when an id contains the separator.
- A reading that differs blocks approval until the person picks one.
- Payments: the read-back flagged goal 3 as weaker than its sentence. Nobody acted on it until step 12 showed what it cost.

### Step 5. Approve and freeze. Person.

- The person approves the statements, never the proofs.
- The goal files are hashed into `frozen.sha256`. From then on no agent may edit them.
- A changed goal goes back to the person and is frozen again.
- Payments: frozen as a draft, not yet approved by a person.

## Phase 2. Build and prove

Agents write and rewrite freely in this phase, and only the gate can say done.

### Step 6. Prove the design before the code. Writer agent, for features with sub-goals.

- A bridge proof shows that the sub-goals together imply the feature goals. It mentions no implementation.
- If it will not prove, the sub-goals are too weak or the feature goal is false. Settle which before building.
- Payments: a 110-line bridge proof.

### Step 7. Write the code and the proofs. Writer agent, in a loop.

- The agent writes the implementation in Lean and one proof per goal, then runs the gate. On a failure it reads the first error, fixes the code or the proof, and runs it again.
- A stuck proof ends one of three ways: a counterexample (fix the code), a goal false for any code (back to the person), or an honest "unproven". Never a `sorry`.
- A small state machine can skip written proofs. A search tool finds the evidence and Lean checks it (steps 10 and 11).
- Payments: a 21-line handler, proven against four sub-goals.

### Step 8. Write wrong versions on purpose. Writer agent.

- One to three mistakes a developer would really make, each proven to break a goal with a concrete sequence of calls.
- A goal that no wrong version breaks may say nothing. Back to step 4.
- Payments: a handler without the signature check is marked paid by one forged call. One without deduplication fulfils the same order twice.

### Step 9. Run the gate. Script.

- Green only if the frozen files are unchanged, nothing banned appears (`sorry`, new axioms, `native_decide`), and everything compiles.
- The top theorem must have exactly the approved type and rest on Lean's standard axioms alone. Every wrong version must be proven wrong.
- Same files, same verdict, every time.
- Payments: both gates passed, on a Lean built from source.

## Phase 3. Understand the proof

Small deterministic tools answer the questions people in the domain ask, and Lean checks every answer.

### Step 10. Build small deterministic tools for the domain. Writer agent.

- Plain programs with no model at run time. They answer the domain's questions, such as "can an order be fulfilled twice?"
- Each answer carries evidence: the full list of reachable states for "no", the shortest order of events for "yes".
- Payments: `payreach`, about 230 lines of TypeScript, 61 states and 177 transitions.

### Step 11. Have Lean check every answer. Script and Lean.

- For "no": the start state is on the list, every step from a listed state stays on the list, and no listed state is bad. Induction then covers every history, however long.
- For "yes": Lean replays the order of events one step at a time.
- Lean also proves that its own step function matches the tool's on every listed state, so the tool never has to be trusted.
- Payments: a bug planted in the search still printed "3 of 3 PROVEN", and Lean rejected it.

### Step 12. Map what holds up each guarantee. Tool and Lean.

- Remove one rule or assumption at a time and ask every question again. Lean checks each answer.
- A rule that holds up nothing goes back to the person. It is dead code, a sign of a weak goal, or a gap in the model of the outside world.
- Payments: 21 answers, with three of six rules idle. One pointed to a weak goal 3 and two to retries missing from the model of Stripe. A stricter goal 3, also checked by Lean, left two idle.

## Phase 4. Connect to production

Lean checks only the Lean version, so this phase ties it to the code that runs and to the real services.

### Step 13. Tie the Lean core to the production code. Writer agent.

- Until something ties them, the TypeScript Lambda is a separate copy that can drift.
- Options, cheapest first: one data file that both the Lambda and the checker read, tests that run both on many inputs and compare, or generating one from the other.
- Payments: not built. A shared handler table is the next step.

### Step 14. Test every assumption against the real service. Writer agent, run against the real service.

- One contract test per `Assumption:` line: Stripe repeats an event, a conditional write fails as promised, a forged signature is rejected.
- The proof is only as good as these assumptions.
- Payments: not built.

### Step 15. Re-check on every change, and report. Script.

- The gates run in CI, so a change that breaks a guarantee cannot merge.
- The report lists each goal as proven, false as written or unproven, plus the trust list and what was not checked.
- At run time, optionally check production logs against the model, or put a rule gate in front of agent actions, as AWS Greenlight does.
- Payments: the report is in the README. CI is not set up.

## How it differs from a test-gated factory

The person approves goals instead of code, and Lean, not the tests, decides when the proven core is done.

| Aspect | Test-gated factory | Lean-gated factory |
| --- | --- | --- |
| A person approves | Code diffs | A few goals, once |
| Done means | Tests pass and a reviewer agrees | Lean accepts every proof |
| Covers | The cases someone thought of | Every case the model allows |
| An agent can cheat by | Editing the tests | Nothing that gets past the gate |
| Bugs show up | Often in production | At proof time, with the exact sequence |
| You trust | The author and the reviewer | Lean's kernel, the goals, the assumptions |

Tests stay for everything outside the proven core, and for every assumption.

## What to trust, and what never to claim

Trust three things: Lean's kernel, the approved goals and every assumption line.

- Proven means the Lean version. The TypeScript is not proven until step 13 is done.
- A bounded model says so every time it is quoted. Payments: one payment, at most two deliveries per event, no retries.
- Say "holds in the model" and "checked by Lean". Never "verified system", and never "guaranteed" on its own.
- A rule that holds up nothing is a finding, not a failure.
- The gate catches mistakes and shortcuts. It is not a sandbox against a determined attacker.

## What is left for payments

Ten of the fifteen steps are done on the payments webhook, and six items are open.

- [ ] Read and approve the goals in `Spec.lean`, decide on the stricter goal 3, and freeze again (step 5).
- [ ] Run both gates on official Lean 4.36.0 on your own machine (step 9).
- [ ] Add Stripe retries to the Lean model, so the retry finding is checked too (steps 2 and 12).
- [ ] Make the Lambda and the checker read one handler table (step 13).
- [ ] Write a contract test for each assumption (step 14).
- [ ] Run the gates in CI on every change (step 15).

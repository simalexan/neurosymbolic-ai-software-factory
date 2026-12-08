---
description: Choose the promises of a component that deserve a proof, and write them and the outside world down in the person's own words
argument-hint: <component>
---

# Goals — decide what must be true

A conversation with the person that ends in two short files: the goals, one numbered sentence
each, and the outside world, one promise per line. It writes no Lean.

**Steps of `FACTORY.md`: 0, 1, 2.**

## Arguments

`$ARGUMENTS` is the component: lowercase letters, digits and single dashes. With none, ask.

- No folder `components/<component>/`: run `make new COMPONENT=<component>` and relay its lines.
  It creates an empty `goals.md` and `world.md`, and nothing else.
- Lines already in `goals.md` or `world.md` are a draft: put each one to the person as a question.
- `frozen.sha256` in the folder: the goals are frozen. A change costs a thaw (the skill
  `factory-flow`, "Changing a frozen goal"); ask whether that is what the person wants.

## Who decides what

- **The person decides** which promises get a proof and every word of both files.
- **Lean and the gate decide** nothing here. From `/spec` on, `make check-spec` and the gate's
  `sentences` check hold both files to `Spec.lean` word for word.
- You draft, ask and write down. You never settle a wording.

## Steps

1. **Learn the component.** Read what exists about it, then ask what it does, what it talks to,
   and what a mistake in it costs.
2. **Choose two to five promises**, the ones where a mistake costs money, safety or trust: state
   machines, money, permissions, limits, events that arrive twice or out of order. Name the poor
   fits (judgement calls, wording, layout) and leave them to tests and review. For each candidate
   ask what a mistake costs, whether it holds for every sequence of events, and what breaking it
   would look like as a concrete sequence of calls.
3. **Write each goal as one sentence** that makes one promise about what the outside can observe,
   says how much it covers ("whatever arrives, in whatever order, however many times"), carries
   its own limits, has no word a proof cannot cash ("properly", "correctly", "should"), and fits
   on one line with no tab, `/-` or `-/`. Before the list is final ask: "Would a component that
   does nothing keep every promise?" and "Read back to you, would this sentence be all you meant,
   and nothing less?"
4. **Write down the outside world.** For every service, queue, store, caller and clock: what it
   sends and who else can send it, how often, in what order, what can fail, what is atomic. One
   sentence per line, starting with the dependency's name. Write the freedoms as well as the
   limits: a freedom left out makes every proof hold about a calmer world. Each line becomes an
   `Assumption:` line and a contract test `/connect` owes; write no promise the dependency does
   not make.
5. **Ask in rounds** with AskUserQuestion, up to four questions each, the cost of a mistake
   first, until the person has confirmed every sentence.
6. **Write the two files**, and nothing else into the folder:
   `components/<component>/goals.md` with one line `N. <sentence>` per goal, numbered from 1, and
   `components/<component>/world.md` with one line `- <sentence>` per promise. No heading, no
   note. Show both once more, change a sentence only on the person's word, and suggest
   `/spec <component>`.

Until `/spec` has run, `make check-spec` and the gates refuse the folder and name what is missing.
That is the right answer for a component nobody has specified yet. Say plainly what was left out:
a promise with no sentence is covered by no proof.

# Third-party material in this repository

Six public projects are used here. This page says what of each is in the repository as a file, and what is only
fetched or built.

| Project | What is here | Licence |
|---|---|---|
| con-leche (https://github.com/leanprover/con-leche), commit `e3f386afa3429c9cae6e8f1280710eb23a120683` | its tables of pinned definitions, as data lines of the assembly file `checker/asm/pn_data.s`, and its prelude, the short list of basic declarations that it puts in front of every file, as data lines of `checker/asm/fr_main.s`, and so in the binary `checker/bin/doppio` and in its bytes as Lean data (`Doppio/Bytes/Binary/`). **Text:** parts of the proof of the checker are derived from it: 168 Lean files hold parts of its Lean text, changed, and 18 more follow it in part; they are named below. The library as a whole is fetched by Lake and is not in the repository | Apache License 2.0, `LICENSES/con-leche-LICENSE` |
| con-ron (https://github.com/leanprover/con-ron), commit `27711c4d1d27fbde2db91f499705f6bb8f504dde` | parts of the proof of the checker are derived from it, in 179 Lean files; 145 of these hold parts of its text, changed. All are named below | Apache License 2.0, `LICENSES/con-ron-LICENSE` |
| con-agua (https://github.com/leanprover/con-agua), commit `1dece27ea7fc485b4aa679bd5d4b24e2f224f69c` | 21 Lean files of the proof of the checker: 13 hold a lemma or a passage of its text, changed, and eight follow it in part. All are named below | Apache License 2.0, `LICENSES/con-agua-LICENSE` |
| Batteries (https://github.com/leanprover-community/batteries), commit `b4b25a3886a16daacaf6615c2eea7170a6e8f458` | two Lean files of the proof of the checker hold lemmas or a definition taken over from it, changed; each names it in a line at its head: `ConLecheX86/F2/Prove/PinsC16/IdnameLemmas.lean` from `Batteries/Data/String/Lemmas.lean` (Copyright (c) 2023 Bulhwi Cha; authors Bulhwi Cha, Mario Carneiro), `ConLecheX86/Prove/F11/Drv/CheckBlockModel.lean` from `Batteries/Data/List/Basic.lean` (Copyright (c) 2016 Microsoft Corporation; author Leonardo de Moura). The library itself is not used | Apache License 2.0, `LICENSES/Batteries-LICENSE` |
| Kraken (https://github.com/AeneasVerif/kraken), commit `f354d1e3462ad3c6d4c8a66fa336ea7d6ed831e0` | Lake fetches the library from this upstream commit. Eight files in this repository incorporate parts of Kraken’s source and credit it: `ConLecheStatement/KrakenWP/Host.lean` and `ConLecheStatement/KrakenWP/Infix.lean`, definitions that Kraken had at its earlier commit `5d7685b828054c8e13c46061889c62ba64091da6` and has taken out since; `ConLecheStatement/TwoCalls.lean`, `ConLecheX86/Isa/DomKeep.lean`, `ConLecheX86/Isa/OutKeep.lean`, `Doppio/Safe/Step.lean`, `Doppio/Safe/Tactic.lean` and `X86WP/Policy.lean`, changed | MIT License, Copyright (c) 2026 AeneasVerif, `LICENSES/Kraken-LICENSE` |
| Lean 4 (https://github.com/leanprover/lean4), release v4.37.0 | nothing; elan installs it | Apache License 2.0, `LICENSES/Lean-LICENSE` |

## The proof of the checker is in part derived from con-leche and con-ron

The proof of the checker, the folder `ConLecheX86/`, restates definitions, statements and proofs of con-leche and of
con-ron in many places, most of them for terms that lie in the program's memory: above all in its folders `M1/` to
`M6/` (`M4b/` before the others), `Level/`, `Names/` and `F2/Models/`, and in parts of `F2/Prove/`, `Hand/` and
`Prove/`; outside this folder one file, `Doppio/Model.lean`, holds a few such lines. The longest single piece is
`ConLecheX86/Names/RenDeep.lean`, which follows con-leche's `Verify/Deep.lean` theorem by theorem. So this folder is
in part derived from these two projects. A few files hold text of con-agua. All three are under the Apache License
2.0; the licences are `LICENSES/con-leche-LICENSE`, `LICENSES/con-ron-LICENSE` and `LICENSES/con-agua-LICENSE`.

The lists below name the files in which such text was found, or which say that they follow one of the three. A file is
listed when at least one of the searches found in it a definition, a theorem or a proof of that project, the same or
followed step by step, or eight lines of its text, or when its own comment said that it was copied, ported or
transcribed, or written after its pattern; a general lemma counts only when eight lines of the project's text stand in
it; tables and single runs of three to seven equal lines are not counted. The files were found by searches with
several programs, by their own comments and by reading; a list may not be complete.

Each listed file has a line at its head: "Holds text of ..., changed" where passages of the project stand in it, as
they are or changed (often only the names), and "Follows ... in part" where no whole passage was found or the readers
did not agree. con-ron is con-leche in Rust, with its own proofs, so a definition can stand in both lists. con-agua is
named only where its text is the nearest of the three. The third column says what was found; where it says only
"definitions, theorems or proofs", they were not counted.

### con-leche: 186 files

168 of them hold definitions, theorems or proofs of con-leche, as they are at the commit above or were at an earlier
one, changed to fit. The second column is con-leche's file, under `ConLeche/`, or `Setlec/` as the folder was called
at first.

28 of the files in this table are in `ConLecheX86/M4b/`.

| Our file | con-leche's file | What our file holds of it, changed |
|---|---|---|
| `ConLecheX86/Compose/Bridge/InstallQuotWhole.lean` | `Verify/PinRen` | one definition or theorem |
| `ConLecheX86/F2/Models/AliasBlk.lean` | `Cached/IndPositivity` | one definition or theorem |
| `ConLecheX86/F2/Models/AliasCtor.lean` | `Cached/IndBlock` | two definitions or theorems |
| `ConLecheX86/F2/Models/AliasM3.lean` | `Cached/CoreC` | one definition, followed step by step |
| `ConLecheX86/F2/Models/AliasRec.lean` | `Kernel/Inductives/RecCheck` | two definitions or theorems |
| `ConLecheX86/F2/Models/BlockOnce.lean` | `Cached/CheckerC`, `Cached/IndPositivity` | one definition, followed step by step |
| `ConLecheX86/F2/Models/DefeqG.lean` | `Cached/CoreC` | five definitions or theorems |
| `ConLecheX86/F2/Models/Fused.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/F2/Models/Head/Bodies14.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/F2/Models/Head/LazyBodyH.lean` | `Kernel/Core` | definitions, theorems or proofs |
| `ConLecheX86/F2/Models/Head/LazyH.lean` | `Cached/CoreC` | lines of the loop that unfolds definitions, for terms in memory |
| `ConLecheX86/F2/Models/Head/LinkIota.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/F2/Models/Head/Order.lean` | `Kernel/CoreOrder` | the order on computations and its proofs, for another kind of computation |
| `ConLecheX86/F2/Models/Head/Rk.lean` | `Kernel/CoreDefs` | one test on a recursor's rules |
| `ConLecheX86/F2/Models/Head/Sim.lean` | `Verify/Inductives/ClassMatchRun` | one short theorem on lists of universe levels |
| `ConLecheX86/F2/Models/Head/StepU.lean` | `Cached/CoreC` | one definition or theorem |
| `ConLecheX86/F2/Models/Head/Steps.lean` | `Verify/BetaSpine` | five definitions or theorems |
| `ConLecheX86/F2/Models/HeadTyRaw.lean` | `Cached/CoreC` | one definition, followed step by step, with a second way added |
| `ConLecheX86/F2/Models/LamWanted.lean` | `Cached/CoreC` | one definition, followed step by step |
| `ConLecheX86/F2/Models/LamWantedPure.lean` | `Verify/Inductives/TargetAuxFire` | lines of a proof by cases |
| `ConLecheX86/F2/Models/PropIrrel.lean` | `Cached/CoreC` | one definition, followed step by step |
| `ConLecheX86/F2/Models/Strict.lean` | `Verify/BinderLoop` | three definitions or theorems |
| `ConLecheX86/F2/Models/StrictLink.lean` | `Verify/Inductives/TargetAuxFire` | passages of proofs or definitions |
| `ConLecheX86/F2/Prove/F10/PrepRBC16.lean` | `Verify/Inductives/NestScope` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F10/PrepRCC16.lean` | `Verify/Inductives/NestScope` | one general lemma on the length of a list |
| `ConLecheX86/F2/Prove/F10/PrepRFC16.lean` | `Verify/Inductives/NestScope` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Blk/RbEndRs2.lean` | `Verify/Cached/DeclPushes` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Blk/ReadBlockBase2.lean` | `Kernel/Inductives/BlockShape` | the last step of reading a block: the elimination level |
| `ConLecheX86/F2/Prove/F11/DmatchLvls.lean` | `Verify/Cached/BridgeCS4` | one general lemma, 9 lines |
| `ConLecheX86/F2/Prove/F11/Drv/CheckBlockOvlT.lean` | `Verify/Cached/BridgeCS4` | one general lemma on two runs in sequence |
| `ConLecheX86/F2/Prove/F11/Drv/CheckBlockSpec.lean` | `Cached/CheckerC` | one definition, up to its last two steps |
| `ConLecheX86/F2/Prove/F11/G4/P1MotiveTy.lean` | `Verify/Cached/BridgeCS4` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G4/Part144/RecTysOk.lean` | `Cached/IndRec` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G4T/MajorOfCuts.lean` | `Cached/IndBlock` | the case of a major premise outside the block |
| `ConLecheX86/F2/Prove/F11/LargeElim.lean` | `Kernel/Inductives/BlockRec` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Leaf/FieldSortsModel.lean` | `Cached/IndPositivity` | one step of a definition, as an equation |
| `ConLecheX86/F2/Prove/F11/Nest/CtorsCs.lean` | `Verify/Cached/BridgeCS4` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Nest/FrameFrl80.lean` | `Verify/Cached/BridgeCS4` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Tbl/BtTabLive.lean` | `Verify/Inductives/BlockShapeInv` | one definition or theorem |
| `ConLecheX86/F2/Prove/F7/Infer/GuardModel.lean` | `Cached/CoreC` | the last step of finding a structure's sort for projections |
| `ConLecheX86/F2/Prove/F7/IotaRecBase.lean` | `Verify/Cached/DiscC3` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F7/IotaRecC.lean` | `Verify/Cached/DiscC3` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F7/Lazy.lean` | `Cached/CoreC` | passages of proofs or definitions |
| `ConLecheX86/F2/Prove/F7/M2c/Cuts.lean` | `Verify/Cached/DiscC3` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F7/MipBase.lean` | `Kernel/CoreDefs` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F7/ReduceProj.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/Lvl/SimpModel.lean` | `Kernel/Level` | one case of the function that simplifies a level, at an earlier commit |
| `ConLecheX86/Hand/Link/ProjLazy.lean` | `Verify/Cached/Grind` | definitions, theorems or proofs |
| `ConLecheX86/Hand/Link/RoundBudget.lean` | `Verify/Deep` | one lemma: an answer does not depend on the depth |
| `ConLecheX86/Hand/Link/UnitBudget.lean` | `Verify/Deep` | two lemmas: an answer does not depend on the depth |
| `ConLecheX86/Hand/LlqReplay.lean` | `Verify/Cached/BridgeCS4` | one general lemma, 9 lines |
| `ConLecheX86/Hand/Model/ProjLazy.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/Level/Core.lean` | `Kernel/Level` | seven definitions or theorems |
| `ConLecheX86/Level/Sound.lean` | `Verify/Level` | 12 definitions or theorems |
| `ConLecheX86/M2/Defs.lean` | `Kernel/CoreDefs` | one definition under another name |
| `ConLecheX86/M2/EnvGrow.lean` | `Verify/Cached/PureRun`, `Model/Inductives/PosDerivTie` | one theorem: a run of declarations keeps the environment well formed |
| `ConLecheX86/M2/ExtKeep.lean` | `Verify/EnvExt` | seven definitions or theorems |
| `ConLecheX86/M2/FactsH.lean` | `Verify/Inductives/NestScope` | one general lemma on the members of a list |
| `ConLecheX86/M2/KindHeadTabs.lean` | `Verify/Inductives/DirectInv` | one theorem with its proof, its conclusion made stronger |
| `ConLecheX86/M2/KindRun.lean` | `Verify/Cached/PureRun` | one definition or theorem |
| `ConLecheX86/M2/Resolves.lean` | `Kernel/CoreDefs` | one definition, clause for clause, with one name more |
| `ConLecheX86/M3a/AbstractLink.lean` | `Verify/AbstractRange` | one definition or theorem |
| `ConLecheX86/M3a/Iota.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/M3a/IotaPartsLink.lean` | `Verify/Cached/DiscC3` | definitions, theorems or proofs |
| `ConLecheX86/M3a/IotaRecLink.lean` | `Verify/Cached/DiscC3` | definitions, theorems or proofs |
| `ConLecheX86/M3a/LiftLink.lean` | `Verify/Cached/BlockPushes` | two definitions or theorems |
| `ConLecheX86/M3a/RedBase.lean` | `Cached/CoreC` | two definitions or theorems |
| `ConLecheX86/M3a/Shared.lean` | `Cached/CoreC` | four functions, branch for branch, for terms in memory |
| `ConLecheX86/M3a/SharedLink.lean` | `Verify/Inductives/NestScope` | one general lemma, 16 lines |
| `ConLecheX86/M3a/Spine.lean` | `Cached/ExprOpsC`, `Kernel/ExprOps`, `Kernel/PropRead` | six definitions or theorems |
| `ConLecheX86/M3a/WhnfCore.lean` | `Cached/CoreC` | definitions, theorems or proofs |
| `ConLecheX86/M3a/WhnfCoreLink.lean` | `Verify/Cached/DiscC4` | definitions, theorems or proofs |
| `ConLecheX86/M3b/Infer.lean` | `Cached/CoreC` | transcribed step for step, for terms in memory |
| `ConLecheX86/M3b/Leaves.lean` | `Verify/Frontend/Olean/Reads`, `Verify/Cached/DiscC4` | one general lemma, 11 lines |
| `ConLecheX86/M3b/ProjGuard.lean` | `Cached/ExprOpsC` | four definitions or theorems |
| `ConLecheX86/M3b/ProjLemmas.lean` | `Verify/Inductives/NestScope` | one general lemma, 16 lines |
| `ConLecheX86/M3c/Defeq.lean` | `Cached/CoreC` | transcribed step for step, for terms in memory |
| `ConLecheX86/M3c/DefeqRead.lean` | `Kernel/CoreDefs` | ten definitions or theorems |
| `ConLecheX86/M3c/Link/Certs.lean` | `Verify/Cached/DiscC2` | eight theorems copied from it |
| `ConLecheX86/M3c/Link/PlainPair.lean` | `Verify/Inductives/ClassGenSyntax`, `Model/Inductives/GenBlockFields`, `Model/Inductives/StructBody`, `Verify/BinderLoop` | one definition on the end of a telescope and three lemmas |
| `ConLecheX86/M3c/Link/Whnf.lean` | `Kernel/Core` | three definitions or theorems |
| `ConLecheX86/M3c/PropPW.lean` | `Kernel/PropRead` | one definition or theorem |
| `ConLecheX86/M3c/Whnf.lean` | `Cached/StateC` | five definitions or theorems |
| `ConLecheX86/M3k/Model.lean` | `Kernel/Level` | definitions, theorems or proofs |
| `ConLecheX86/M3k/OpenLink.lean` | `Verify/Cached/BridgeCS4` | one general lemma on two runs in sequence |
| `ConLecheX86/M3k/RkSlot.lean` | `Rules/Mono` | two theorems on a larger environment |
| `ConLecheX86/M3k/Spec.lean` | `Verify/Cached/Grind` | definitions, theorems or proofs |
| `ConLecheX86/M3k/Triple.lean` | `Verify/Cached/BridgeCS4` | one general lemma on two runs in sequence |
| `ConLecheX86/M4a/BlockRes.lean` | `Verify/Inductives/BlockShapeInv` | four definitions or theorems |
| `ConLecheX86/M4a/CtorTele.lean` | `Verify/EnvWF` | one theorem on the search in an environment |
| `ConLecheX86/M4a/CtorTeleRun.lean` | `Semantics/Inductives/BlockConsFind`, `Model/Inductives/BlockFormers` | two theorems on the types of a block |
| `ConLecheX86/M4a/Env.lean` | `Kernel/Env` | three definitions or theorems |
| `ConLecheX86/M4a/Front.lean` | `Semantics/DeclWF` | one definition or theorem |
| `ConLecheX86/M4a/NamesLink.lean` | `Verify/Frontend/Olean/Equiv` | one general lemma on the members of a list |
| `ConLecheX86/M4a/NatPins.lean` | `Cached/Needs` | four definitions or theorems |
| `ConLecheX86/M4a/NatPinsLink.lean` | `Semantics/Bridge/DeclRun` | 13 definitions or theorems |
| `ConLecheX86/M4a/Pinned.lean` | `Kernel/Basis` | five definitions or theorems |
| `ConLecheX86/M4a/PinnedLink.lean` | `Kernel/CoreDefs` | five checks restated |
| `ConLecheX86/M4a/StrGateLink.lean` | `Verify/Cached/BridgeCS1` | one short theorem on the pins of strings |
| `ConLecheX86/M4a/Walks.lean` | `Kernel/Level` | one definition or theorem |
| `ConLecheX86/M4a/WalksLink.lean` | `Kernel/CheckerBase` | three definitions or theorems |
| `ConLecheX86/M4b/Base.lean` | `Kernel/CheckerBase`, `Cached/StateC` | three definitions or theorems |
| `ConLecheX86/M4b/BlockInstall.lean` | `Cached/IndBlock`, `Cached/IndPositivity`, `Kernel/Inductives/BlockInstall` | 12 definitions or theorems |
| `ConLecheX86/M4b/BlockRec.lean` | `Kernel/Inductives/BlockRec` | one definition |
| `ConLecheX86/M4b/BlockShape.lean` | `Kernel/Inductives/BlockShape` | eight definitions or theorems |
| `ConLecheX86/M4b/BlockTail.lean` | `Cached/CheckerC`, `Kernel/Inductives/BlockTail` | three definitions or theorems |
| `ConLecheX86/M4b/ClassRead.lean` | `Kernel/Inductives/ClassRead`, `Kernel/Inductives/GenRec` | three definitions or theorems |
| `ConLecheX86/M4b/GenRec.lean` | `Kernel/Inductives/GenRec` | 20 definitions or theorems |
| `ConLecheX86/M4b/Install.lean` | `Kernel/Install` | two definitions or theorems |
| `ConLecheX86/M4b/IotaRead.lean` | `Kernel/Inductives/IotaRead`, `Cached/IotaReadC` | five definitions or theorems |
| `ConLecheX86/M4b/Positivity.lean` | `Kernel/Inductives/Positivity` | 17 definitions or theorems |
| `ConLecheX86/M4b/Proof/BlockInstall.lean` | `Verify/Cached/BlockRunC`, `Verify/Cached/NestPosC`, `Verify/ExceptBind` | proofs modelled on the first two, and one definition or theorem |
| `ConLecheX86/M4b/Proof/BlockShape.lean` | `Kernel/Inductives/BlockShape` | passages of proofs or definitions |
| `ConLecheX86/M4b/Proof/ClassRead.lean` | `Verify/ConstsBound` | one proof copied from it |
| `ConLecheX86/M4b/Proof/GenRec.lean` | `Verify/Cached/GenRecC` | proofs modelled on it |
| `ConLecheX86/M4b/Proof/Install.lean` | `Kernel/Inductives/BlockInstall` | one definition, followed step by step |
| `ConLecheX86/M4b/Proof/IotaRead.lean` | `Kernel/Inductives/IotaEq` | one definition or theorem |
| `ConLecheX86/M4b/Proof/PosWalks.lean` | `Kernel/Inductives/Positivity` | one definition or theorem |
| `ConLecheX86/M4b/Proof/Positivity.lean` | `Verify/Cached/NestPosC`, `Cached/IndPositivity`, `Verify/Frontend/Olean/Equiv` | proofs modelled on the first, and two definitions or theorems |
| `ConLecheX86/M4b/Proof/RecCheck.lean` | `Kernel/ExprOps` | passages of proofs or definitions |
| `ConLecheX86/M4b/Proof/ResShape.lean` | `Verify/Inductives/GenRecRun`, `Verify/Cached/PureRun` | one definition or theorem |
| `ConLecheX86/M4b/Proof/StructParts.lean` | `Kernel/ExprOps` | passages of proofs or definitions |
| `ConLecheX86/M4b/RecCheck.lean` | `Kernel/Inductives/RecCheck` | seven definitions or theorems |
| `ConLecheX86/M4b/Route.lean` | `Kernel/Env` | one definition or theorem |
| `ConLecheX86/M4b/Shim.lean` | `Kernel/Env` | 13 definitions or theorems |
| `ConLecheX86/M4b/StreamRecs.lean` | `Kernel/Inductives/StreamRecs` | nine definitions or theorems |
| `ConLecheX86/M4b/StructInstall.lean` | `Cached/IndBlock`, `Cached/IndPositivity`, `Cached/IndTail` | three definitions or theorems |
| `ConLecheX86/M4b/StructParts.lean` | `Kernel/Inductives/StructParts` | five definitions or theorems |
| `ConLecheX86/M4b/SumInstall.lean` | `Cached/IndBlock` | three definitions or theorems |
| `ConLecheX86/M5/LinkInd.lean` | `Verify/Frontend/Olean/GroupSame` | two definitions or theorems |
| `ConLecheX86/M5/Parse.lean` | `Frontend/ExportC` | passages of proofs or definitions |
| `ConLecheX86/M5/Prep.lean` | `Frontend/NatOpGround` | four definitions or theorems |
| `ConLecheX86/M5/PrepLink.lean` | `Model/Inductives/GenRuleSyn` | two definitions or theorems |
| `ConLecheX86/M6/PinsNoStr.lean` | `Verify/Inductives/NestScope` | one general lemma on lists |
| `ConLecheX86/M6/PinsScan.lean` | `PinGen/Dump` | one definition or theorem |
| `ConLecheX86/Names/Ren.lean` | `Verify/PropRead`, `Verify/Shift`, `Verify/InstSpine` | lemmas on a term whose variables get other numbers; con-leche's are for a shift |
| `ConLecheX86/Names/RenDeep.lean` | `Verify/Deep` | the proof that the checker's functions do not see how a term's variables are numbered, theorem by theorem; con-leche's is for a shift of the numbers |
| `ConLecheX86/Prove/F1/Canon.lean` | `Verify/Frontend/FalseLines` | two definitions or theorems |
| `ConLecheX86/Prove/F1/LineSchema.lean` | `Verify/Scan/Schema` | adapted from it |
| `ConLecheX86/Prove/F1/NatListLemmas.lean` | `Verify/Scan/Proof/JsonParseCorrect`, `Verify/Scan/Proof/Objects` | two short theorems on the JSON reader |
| `ConLecheX86/Prove/F1/ObjListLemmas.lean` | `Verify/Scan/Proof/Scalars` | one short theorem on the JSON reader |
| `ConLecheX86/Prove/F1/PgJson.lean` | `Verify/Scan/Proof/JsonParseCorrect`, `Verify/Scan/Proof/Objects`, `Verify/Scan/Proof/Scalars` | short theorems on the JSON reader |
| `ConLecheX86/Prove/F1/PgMetaRun.lean` | `Verify/Scan/Proof/Objects` | definitions, theorems or proofs |
| `ConLecheX86/Prove/F1/PgSpec.lean` | `Frontend/Scan/Equiv` | three definitions or theorems |
| `ConLecheX86/Prove/F10/HoistPMC16.lean` | `Frontend/NatOpGround` | two functions inside one definition: a key and an order |
| `ConLecheX86/Prove/F10/HoistPureC16.lean` | `Frontend/NatOpGround` | passages of proofs or definitions |
| `ConLecheX86/Prove/F11/Blk/CtorGroupsC.lean` | `Kernel/Inductives/Positivity` | one definition or theorem |
| `ConLecheX86/Prove/F11/Blk/InstallIBCtorB.lean` | `Verify/Cached/DeclPushes` | one theorem on the constants added to an environment |
| `ConLecheX86/Prove/F11/DgenDeclKeepB.lean` | `Verify/Cached/BridgeCS4` | one general lemma on two runs in sequence |
| `ConLecheX86/Prove/F11/DreadRecords.lean` | `Verify/Inductives/GenRecScoped` | one definition or theorem |
| `ConLecheX86/Prove/F11/DreadSlotsModel.lean` | `Verify/Inductives/GenRecScoped` | three definitions or theorems |
| `ConLecheX86/Prove/F11/Drv/CheckBlockModel.lean` | `Verify/Cached/DeclPushes`, `Verify/Frontend/Olean/GroupSame` | two definitions on lists and runs, with their rules |
| `ConLecheX86/Prove/F11/Drv/CheckBlockSpec.lean` | `Cached/CheckerC` | one definition, up to its last two steps |
| `ConLecheX86/Prove/F11/Drv/PassFreezeModel.lean` | `Verify/Inductives/GenRecScoped` | four definitions or theorems |
| `ConLecheX86/Prove/F11/G4/FeRBase.lean` | `Kernel/Inductives/RecCheck` | definitions, theorems or proofs |
| `ConLecheX86/Prove/F11/G4/LitShapeHitList.lean` | `Verify/EnvGuards` | one theorem on the type of the byte array's constructor |
| `ConLecheX86/Prove/F11/G4/P4BlockModel.lean` | `Verify/Inductives/GenRecScoped` | four definitions or theorems |
| `ConLecheX86/Prove/F11/G4/Part144/MtModel.lean` | `Verify/Inductives/ClassGenMinorSyn` | one definition or theorem |
| `ConLecheX86/Prove/F11/G4T/MinorSlotSpec.lean` | `Kernel/Inductives/GenRec` | passages of proofs or definitions |
| `ConLecheX86/Prove/F11/LeafForm.lean` | `Cached/IndBlock` | one definition or theorem |
| `ConLecheX86/Prove/F11/NestN/RootFlat.lean` | `Verify/Cached/BridgeCS4`, `Verify/Cached/BridgeCSDecl` | two general lemmas on runs |
| `ConLecheX86/Prove/F7/LeafModel.lean` | `Kernel/ExprOps` | the list of a term's free variables, as a function on the store |
| `ConLecheX86/Prove/F9/DeclStepNames.lean` | `Verify/Frontend/Olean/Reads` | one definition or theorem |
| `ConLecheX86/Prove/F9/PinListLink.lean` | `Kernel/Basis` | five definitions or theorems |
| `ConLecheX86/Prove/F9/PinsB/Iface.lean` | `Verify/Frontend/Olean/Reads` | definitions, theorems or proofs |
| `ConLecheX86/Prove/Nat/NatNode.lean` | `Cached/StateC` | two definitions or theorems |
| `ConLecheX86/Prove/Pins/NatLemmas.lean` | `Verify/Scan/Proof/Scalars` | one definition or theorem |
| `Doppio/Model.lean` | `Verify/IsModelRecords` | passages of proofs or definitions |

The other 18 follow con-leche in part: their own comments said that they were ported or transcribed from it and no
whole passage was found, or the readers did not agree whether its text stands in them, or only the shape of a
definition is con-leche's: `ConLecheX86/F2/Prove/F11/Drv/CheckInds.lean`,
`ConLecheX86/F2/Prove/F9/PinsB/LitShapePins.lean`, `ConLecheX86/F2/Prove/F9/Sg/GatesModel.lean`,
`ConLecheX86/F2/Prove/Head/WmIotaModel.lean`, `ConLecheX86/Level/Exact.lean`, `ConLecheX86/M3a/IotaLinkMajor.lean`,
`ConLecheX86/M3a/IotaLinkShared.lean`, `ConLecheX86/M3c/Link/Readers.lean`, `ConLecheX86/M3k/Levels.lean`,
`ConLecheX86/M3k/MaskRen.lean`, `ConLecheX86/M4a/Arms.lean`, `ConLecheX86/M4a/Top.lean`,
`ConLecheX86/M6/PinsLink.lean`, `ConLecheX86/Prove/F11/Blk/DecDLive.lean`, `ConLecheX86/Prove/F11/DgenNIdx.lean`,
`ConLecheX86/Prove/F11/DgenSpine.lean`, `ConLecheX86/Prove/F11/G4/P4MajorsModel.lean`,
`ConLecheX86/Prove/F9/PinView.lean`.

### con-ron: 179 files

145 of them hold definitions, theorems or proofs of con-ron, changed or word for word. The second column is con-ron's
file, under `proof/ConRon/`.

47 of the files in this table are in `ConLecheX86/M4b/`.

| Our file | con-ron's file | What our file holds of it, changed |
|---|---|---|
| `ConLecheX86/Compose/Bridge/FormerShape.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Models/AliasBlk.lean` | `Bridge/Inductives/BlockShape` | ten definitions or theorems |
| `ConLecheX86/F2/Models/AliasCtor.lean` | `Bridge/Inductives/SumInstall` | eight definitions or theorems |
| `ConLecheX86/F2/Models/AliasRec.lean` | `Bridge/Inductives/RecCheck` | nine definitions or theorems |
| `ConLecheX86/F2/Models/BlockOnce.lean` | `Bridge/Inductives/BlockTail` | four definitions or theorems |
| `ConLecheX86/F2/Models/Head/LazyBodyH.lean` | `Arena/Core` | definitions, theorems or proofs |
| `ConLecheX86/F2/Models/HeadTyRawLink.lean` | `Bridge/Core/Arms/Infer` | one theorem, on the type of a constant |
| `ConLecheX86/F2/Prove/F11/Blk/IndDeclModel.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/F2/Prove/F11/Blk/IndGlueCsLive202.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/F2/Prove/F11/Blk/ReadBlockBase2.lean` | `Arena/Inductives/BlockShape` | three pieces of one definition, as functions |
| `ConLecheX86/F2/Prove/F11/Blk/ReadBlockLps.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Prove/F11/Blk/ReadBlockModel2.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Prove/F11/DgenCuts.lean` | `Arena/Inductives/GenRec` | the last part of the generated recursors' check |
| `ConLecheX86/F2/Prove/F11/DgenModel.lean` | `Bridge/Pers` | two general lemmas, 15 lines |
| `ConLecheX86/F2/Prove/F11/DreadReadModel.lean` | `Arena/Inductives/ClassRead`, `Bridge/Modular/Graph` | the second half of one step of a definition |
| `ConLecheX86/F2/Prove/F11/Drv/CheckBlockOvl.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Prove/F11/Drv/CheckBlockOvlT.lean` | `Bridge/Pers` | four general lemmas on runs |
| `ConLecheX86/F2/Prove/F11/Drv/CheckBlockSpec.lean` | `Arena/Inductives/BlockTail` | one definition, up to its last two steps |
| `ConLecheX86/F2/Prove/F11/Drv/PassCallees.lean` | `Arena/Inductives/BlockInstall` | one definition, without its first line |
| `ConLecheX86/F2/Prove/F11/Drv/ReduceMembersBase.lean` | `Bridge/Pers` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G0/OpenModel.lean` | `Arena/Core` | one step of a definition, as an equation |
| `ConLecheX86/F2/Prove/F11/G2/Tele.lean` | `Bridge/Pers` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G4/FireLem151.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Prove/F11/G4/P0bRRofTail.lean` | `Bridge/Pers` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G4/P2Spec.lean` | `Arena/Inductives/GenRec` | one definition, without its first line |
| `ConLecheX86/F2/Prove/F11/G4/P6Model.lean` | `Bridge/Inductives/GenRec`, `Refine2/Inductives/GenRec` | two definitions or theorems |
| `ConLecheX86/F2/Prove/F11/G4/Part144/CbcEntryModel.lean` | `Bridge/Inductives/ClassRead` | steps of four proofs on the reading of recursors |
| `ConLecheX86/F2/Prove/F11/G4/Part144/MtModel.lean` | `Arena/Inductives/GenRec` | the minor premise's type and its loop, as equations |
| `ConLecheX86/F2/Prove/F11/G4/Part144/RecTysOk.lean` | `Arena/Inductives/GenRec` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/G4T/ClassesCtorsJoinB.lean` | `Arena/Inductives/GenRec` | the last step of building a class's constructor |
| `ConLecheX86/F2/Prove/F11/G4T/MajorOfCuts.lean` | `Arena/Inductives/RecCheck` | one definition or theorem |
| `ConLecheX86/F2/Prove/F11/LargeElim.lean` | `Arena/Inductives/BlockRec` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Leaf/FieldSortsModel.lean` | `Arena/Inductives/StructInstall` | one step of a definition, as an equation |
| `ConLecheX86/F2/Prove/F11/Nest/ContInst.lean` | `Arena/Inductives/Positivity` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Nest/ContainerLoopLemmas.lean` | `Bridge/Pers` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/Nest/CtorsCuts.lean` | `Arena/Inductives/Positivity` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F11/NestN/NctxForms.lean` | `Arena/Inductives/BlockInstall` | one definition, without its first line |
| `ConLecheX86/F2/Prove/F11/NestN/NctxModel.lean` | `Arena/Inductives/BlockInstall` | one record |
| `ConLecheX86/F2/Prove/F11/NestN/NctxRes158.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/F2/Prove/F11/ReplacePure.lean` | `Arena/Inductives/Positivity` | two definitions, as functions on the store |
| `ConLecheX86/F2/Prove/F11/RfvPolicy.lean` | `Arena/Inductives/Positivity` | three cases of two definitions, as equations |
| `ConLecheX86/F2/Prove/F11/SlotLive259.lean` | `Bridge/Inductives/ClassRead` | steps of three proofs on the reading of recursors |
| `ConLecheX86/F2/Prove/F11/StreamForm.lean` | `Arena/Inductives/StreamRecs` | the three checks that open one function, as a definition |
| `ConLecheX86/F2/Prove/F11/StreamNestedModel.lean` | `Arena/Inductives/StreamRecs` | one case of a definition, as an equation |
| `ConLecheX86/F2/Prove/F11/Tbl/CtModel.lean` | `Arena/Inductives/StructInstall` | one definition or theorem |
| `ConLecheX86/F2/Prove/F11/TpdModel.lean` | `Arena/Inductives/RecCheck` | one definition or theorem |
| `ConLecheX86/F2/Prove/F7/ProjPair.lean` | `Bridge/Core/Arms/Defeq` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/PinsC16/IdnameLemmas.lean` | `Refine2/Frontend/Olean/Version` | two definitions or theorems |
| `ConLecheX86/M1/LinkBase.lean` | `Arena/Denote` | two definitions or theorems |
| `ConLecheX86/M1/Opt.lean` | `Arena/Denote` | two definitions, a map over two and over three optional values |
| `ConLecheX86/M3a/IotaRead.lean` | `Arena/Monad`, `Arena/Intern` | passages of proofs or definitions |
| `ConLecheX86/M3a/WhnfCoreLink.lean` | `Bridge/Core/Walks/BetaSpine` | definitions, theorems or proofs |
| `ConLecheX86/M3b/Infer.lean` | `Arena/Core` | passages of proofs or definitions |
| `ConLecheX86/M3b/InferPure.lean` | `Bridge/Core/Arms/Infer` | one definition or theorem |
| `ConLecheX86/M3b/SpineLemmas.lean` | `Bridge/Core/Walks/InferSpine` | passages of proofs or definitions |
| `ConLecheX86/M3c/Defeq.lean` | `Arena/Core` | passages of proofs or definitions |
| `ConLecheX86/M3c/Link/Lazy.lean` | `Bridge/Core/Arms/DefeqBinders` | two short theorems on a binder |
| `ConLecheX86/M3c/Link/PlainPair.lean` | `Bridge/Core/Arms/InferIO` | one theorem, on the type of a constant |
| `ConLecheX86/M3k/Knot.lean` | `Bridge/Core/Knot`, `Bridge/Core/Induction` | the first case of the induction over the checker's functions, and the outline of its step |
| `ConLecheX86/M3k/Spec.lean` | `Bridge/Core/Knot` | definitions, theorems or proofs |
| `ConLecheX86/M3k/Triple.lean` | `Bridge/Core/Memo` | passages of proofs or definitions |
| `ConLecheX86/M4a/NatPinsLink.lean` | `Bridge/Checker/DeclVal`, `Bridge/Core/Walks/BinderLoop` | two relations and their rules |
| `ConLecheX86/M4b/Base.lean` | `Arena/Monad`, `Arena/Core` | nine definitions or theorems |
| `ConLecheX86/M4b/BlockInstall.lean` | `Arena/Inductives/BlockInstall` | 16 definitions or theorems |
| `ConLecheX86/M4b/BlockRec.lean` | `Arena/Inductives/BlockRec` | one definition or theorem |
| `ConLecheX86/M4b/BlockShape.lean` | `Arena/Inductives/BlockShape` | 18 definitions or theorems |
| `ConLecheX86/M4b/BlockTail.lean` | `Arena/Inductives/BlockTail` | nine definitions or theorems |
| `ConLecheX86/M4b/ClassRead.lean` | `Arena/Inductives/ClassRead` | ten definitions or theorems |
| `ConLecheX86/M4b/FieldTele.lean` | `Arena/Inductives/FieldTele` | one definition or theorem |
| `ConLecheX86/M4b/GenRec.lean` | `Arena/Inductives/GenRec` | 36 definitions or theorems |
| `ConLecheX86/M4b/Install.lean` | `Arena/Install` | six definitions or theorems |
| `ConLecheX86/M4b/IotaRead.lean` | `Arena/Inductives/IotaRead` | 25 definitions or theorems |
| `ConLecheX86/M4b/Positivity.lean` | `Arena/Inductives/Positivity` | 57 definitions or theorems |
| `ConLecheX86/M4b/Proof/BlockInstall.lean` | `Bridge/Inductives/BlockInstall`, `Bridge/Rel` | 34 definitions or theorems |
| `ConLecheX86/M4b/Proof/BlockRec.lean` | `Bridge/Inductives/BlockRec`, `Bridge/Inductives/Records`, `Bridge/Inductives/BlockShape` | five definitions or theorems |
| `ConLecheX86/M4b/Proof/BlockShape.lean` | `Bridge/Inductives/BlockShape` | 73 definitions or theorems |
| `ConLecheX86/M4b/Proof/BlockTail.lean` | `Bridge/Inductives/BlockTail` | 25 definitions or theorems |
| `ConLecheX86/M4b/Proof/ClassRead.lean` | `Bridge/Inductives/ClassRead` | 51 definitions or theorems |
| `ConLecheX86/M4b/Proof/Compat.lean` | `Arena/Frontend/Readback` | five definitions or theorems |
| `ConLecheX86/M4b/Proof/Decl.lean` | `Bridge/Inductives/Decl` | two definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Decode.lean` | `Bridge/Grind` | 70 definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Env.lean` | `Bridge/Checker/Inv`, `Bridge/StateOK` | two definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/ExprOps.lean` | `Bridge/ExprOps/Spine`, `Bridge/Rel`, `Bridge/Pers` | 18 definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Knot.lean` | `Bridge/Inductives/Rel`, `Bridge/Core/Knot`, `Bridge/Checker/Hyp` | 11 definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Rel.lean` | `Bridge/Inductives/Rel` | 24 definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Run.lean` | `Bridge/Inductives/Run` | 30 definitions or theorems |
| `ConLecheX86/M4b/Proof/Facts/Specs.lean` | `Bridge/Checker/Basis`, `Bridge/Pers`, `Bridge/Specs`, `Bridge/Checker/Names`, `Bridge/StateOK` | 19 definitions or theorems |
| `ConLecheX86/M4b/Proof/FieldTele.lean` | `Bridge/Inductives/FieldTele` | passages of proofs or definitions |
| `ConLecheX86/M4b/Proof/Frame.lean` | `Bridge/Pers`, `Bridge/Inductives/Rel`, `Bridge/Inductives/Records` | 37 definitions or theorems |
| `ConLecheX86/M4b/Proof/GenRec.lean` | `Bridge/Inductives/GenRec`, `Bridge/Inductives/Run`, `Bridge/Rel` | 167 definitions or theorems |
| `ConLecheX86/M4b/Proof/Install.lean` | `Bridge/Inductives/Install` | 41 definitions or theorems |
| `ConLecheX86/M4b/Proof/IotaRead.lean` | `Bridge/Inductives/IotaRead` | 46 definitions or theorems |
| `ConLecheX86/M4b/Proof/PosWalks.lean` | `Bridge/Inductives/PosWalks` | 82 definitions or theorems |
| `ConLecheX86/M4b/Proof/Positivity.lean` | `Bridge/Inductives/Positivity` | 123 definitions or theorems |
| `ConLecheX86/M4b/Proof/RecCheck.lean` | `Bridge/Inductives/RecCheck` | 109 definitions or theorems |
| `ConLecheX86/M4b/Proof/Records.lean` | `Bridge/Inductives/Records` | 27 definitions or theorems |
| `ConLecheX86/M4b/Proof/Rerun.lean` | `Bridge/Pers` | 12 definitions or theorems |
| `ConLecheX86/M4b/Proof/Sk/Need.lean` | `Bridge/Grind`, `Bridge/Inductives/Rel`, `Bridge/Inductives/Run`, `Bridge/StateOK` | eight definitions or theorems |
| `ConLecheX86/M4b/Proof/StreamRecs.lean` | `Bridge/Inductives/StreamRecs` | 46 definitions or theorems |
| `ConLecheX86/M4b/Proof/StructInstall.lean` | `Bridge/Inductives/StructInstall` | four definitions or theorems |
| `ConLecheX86/M4b/Proof/StructParts.lean` | `Bridge/Inductives/StructParts`, `Bridge/Core/Walks/Telescope` | 36 definitions or theorems |
| `ConLecheX86/M4b/Proof/SumInstall.lean` | `Bridge/Inductives/SumInstall`, `Bridge/Rel` | 33 definitions or theorems |
| `ConLecheX86/M4b/RecCheck.lean` | `Arena/Inductives/RecCheck` | 11 definitions or theorems |
| `ConLecheX86/M4b/Route.lean` | `Arena/CheckerBase`, `Arena/Env` | two definitions or theorems |
| `ConLecheX86/M4b/Shim.lean` | `Arena/Core`, `Arena/ExprOps` | 37 definitions or theorems |
| `ConLecheX86/M4b/StreamRecs.lean` | `Arena/Inductives/StreamRecs` | 13 definitions or theorems |
| `ConLecheX86/M4b/StructInstall.lean` | `Arena/Inductives/StructInstall` | three definitions or theorems |
| `ConLecheX86/M4b/StructParts.lean` | `Arena/Inductives/StructParts` | five definitions or theorems |
| `ConLecheX86/M4b/SumInstall.lean` | `Arena/Inductives/SumInstall` | four definitions or theorems |
| `ConLecheX86/M6/PinsNoStr.lean` | `Arena/Denote` | two general lemmas, 9 lines |
| `ConLecheX86/Prove/F10/HoistPMC16.lean` | `Arena/Frontend/NatOpGround`, `Refine2/Frontend/NatOpGround` | the order in which declarations are moved: two definitions and lemmas on them |
| `ConLecheX86/Prove/F11/Blk/IndDeclModel.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/Prove/F11/Blk/InstallIBBumpCaps.lean` | `Bridge/Inductives/Install` | one definition or theorem |
| `ConLecheX86/Prove/F11/Blk/InstallIBBumpRecs.lean` | `Bridge/Inductives/Install` | one property of runs and three rules for it |
| `ConLecheX86/Prove/F11/Blk/InstallIBModel.lean` | `Bridge/Pers` | two definitions or theorems |
| `ConLecheX86/Prove/F11/Blk/ReadBlockLps.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/Blk/ReadBlockModel.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/Blk/StepFreshNames.lean` | `Bridge/Inductives/Install` | the steps of one proof, for another statement |
| `ConLecheX86/Prove/F11/DabsSpec.lean` | `Arena/Inductives/RecCheck` | definitions, theorems or proofs |
| `ConLecheX86/Prove/F11/DreadRead.lean` | `Refine2/Inductives/ClassRead`, `Arena/Inductives/ClassRead` | one definition, followed step by step |
| `ConLecheX86/Prove/F11/Drv/BlockConstNames.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/Prove/F11/Drv/CheckBlockModel.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/Drv/CheckBlockPassModel.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/Drv/CheckBlockSpec.lean` | `Arena/Inductives/BlockTail` | one definition or theorem |
| `ConLecheX86/Prove/F11/Drv/CheckBlockTailR2L.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/Drv/MemberFlagsCheck.lean` | `Arena/Inductives/StreamRecs` | three conditions of one definition, as functions |
| `ConLecheX86/Prove/F11/Drv/PartNameNodup.lean` | `Bridge/Inductives/BlockTail` | one theorem on the test for repeated names |
| `ConLecheX86/Prove/F11/Drv/PassFreezeModel.lean` | `Bridge/Pers` | two general lemmas, 15 lines |
| `ConLecheX86/Prove/F11/EnvKeepRead.lean` | `Bridge/Pers` | definitions, theorems or proofs |
| `ConLecheX86/Prove/F11/G0/LooseLink.lean` | `Bridge/Core/Walks/Telescope` | nine definitions or theorems |
| `ConLecheX86/Prove/F11/G0/StripModel.lean` | `Arena/ExprOps` | one step of a definition |
| `ConLecheX86/Prove/F11/G2/Tele.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/G4/P1TmajAt.lean` | `Arena/Inductives/RecCheck` | one record |
| `ConLecheX86/Prove/F11/G4/Part144/MtModel.lean` | `Arena/Inductives/GenRec` | the loop over a minor premise's inductive hypotheses, as equations |
| `ConLecheX86/Prove/F11/G4/Part190/Mt190Pre.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/Prove/F11/Iota/Model.lean` | `Arena/Inductives/IotaRead` | passages of proofs or definitions |
| `ConLecheX86/Prove/F11/Leaf/CtorResidModel.lean` | `Bridge/Pers` | two general lemmas, 15 lines |
| `ConLecheX86/Prove/F11/Leaf/FamTeleModel.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F11/LeafForm.lean` | `Arena/Inductives/StructInstall` | one definition, followed step by step |
| `ConLecheX86/Prove/F11/OpenRun.lean` | `Bridge/Pers` | two general lemmas on runs |
| `ConLecheX86/Prove/F11/ReplacePure.lean` | `Arena/Inductives/Positivity` | three definitions, as functions on the store |
| `ConLecheX86/Prove/F11/Tbl/RecFireModel.lean` | `Bridge/Pers` | one general lemma, 11 lines |
| `ConLecheX86/Prove/F9/PinListLink.lean` | `Bridge/Checker/Basis`, `Bridge/Specs` | one function and two theorems on pinned definitions |
| `ConLecheX86/Prove/Nat/Limbs.lean` | `Refine/Nat` | one general lemma on numbers |
| `Doppio/Model.lean` | `Bridge/RecordsStored` | one proof: every accepted record stands in the environment |

The other 34 follow con-ron in part: their own comments said so and no whole passage was found, or the readers did not
agree whether its text stands in them: `ConLecheX86/F2/Models/DefeqG.lean`,
`ConLecheX86/F2/Prove/F11/Blk/ReadBlockRsF2.lean`, `ConLecheX86/F2/Prove/Lvl/LeqModel.lean`,
`ConLecheX86/Hand/Link/ProjOneDelta.lean`, `ConLecheX86/M1/Store.lean`, `ConLecheX86/M3a/IotaLinkBase.lean`,
`ConLecheX86/M3a/IotaPartsLink.lean`, `ConLecheX86/M3a/IotaRecLink.lean`, `ConLecheX86/M3a/IotaSpec.lean`,
`ConLecheX86/M3a/RedLink.lean`, `ConLecheX86/M3a/SharedLink.lean`, `ConLecheX86/M3a/WalkBase.lean`,
`ConLecheX86/M3b/Binders.lean`, `ConLecheX86/M3b/BindersLemmas.lean`, `ConLecheX86/M3b/Hyp.lean`,
`ConLecheX86/M3b/InferLink.lean`, `ConLecheX86/M3b/Leaves.lean`, `ConLecheX86/M3b/Proj.lean`,
`ConLecheX86/M3b/Runs.lean`, `ConLecheX86/M3b/Spine.lean`, `ConLecheX86/M3c/Whnf.lean`, `ConLecheX86/M3k/Model.lean`,
`ConLecheX86/M3k/PhaseBase.lean`, `ConLecheX86/M4a/Kind.lean`, `ConLecheX86/M4a/Pinned.lean`,
`ConLecheX86/M4b/Arm.lean`, `ConLecheX86/M4b/IndLink.lean`, `ConLecheX86/M4b/Link.lean`,
`ConLecheX86/M4b/Proof/Facts.lean`, `ConLecheX86/M4b/RefCore.lean`, `ConLecheX86/M6/Builtin.lean`,
`ConLecheX86/Prove/F11/Blk/CtorGroupsC.lean`, `ConLecheX86/Prove/F11/DgenNIdx.lean`,
`ConLecheX86/Prove/F11/DreadRecords.lean`.

### con-agua: 21 files

Most of it is general lemmas about lists and numbers. 13 of the files hold text of con-agua. The second column is
con-agua's file, under `ConAgua/`.

| Our file | con-agua's file | What our file holds of it, changed |
|---|---|---|
| `ConLecheX86/F2/Compose/Bridge/PinViewWhole.lean` | `Arena/IndKindEnvProof` | one general lemma on lists |
| `ConLecheX86/F2/Prove/F7/StructEtaCert.lean` | `Arena/StoreFields` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/F7/StructEtaFullFront.lean` | `Arena/StoreFields` | definitions, theorems or proofs |
| `ConLecheX86/F2/Prove/PinsC16/F9/PinsC/DivModPinSubst.lean` | `Arena/RecFireCore` | definitions, theorems or proofs |
| `ConLecheX86/M3k/EnvGrow.lean` | `Arena/IndT/CheckIndDecl`, `Arena/IndT/TailRef` | two general lemmas on lists |
| `ConLecheX86/M4a/NatPinsLink.lean` | `Arena/IndT/TailRef`, `Arena/RecFireCore` | one general lemma on lists |
| `ConLecheX86/M6/BiRunLink.lean` | `Arena/IndKindEnvProof` | one general lemma on lists |
| `ConLecheX86/M6/PinsLink.lean` | `Arena/IndT/TailRef`, `Arena/IndKindEnvProof`, `Arena/IndInstallSpec/ConsBlockCtors`, `Arena/DefEqLeaves` | four general lemmas on lists |
| `ConLecheX86/Prove/F1/PvFlatLemmas.lean` | `Arena/FreezeSpec`, `Front/IndApplyRefine5` | a running sum and two lemmas on it |
| `ConLecheX86/Prove/F1/ValLinkLemmas.lean` | `Arena/FreezeSpec` | one general lemma on sums |
| `ConLecheX86/Prove/F11/DabsSpec.lean` | `Arena/RecCheckSpec/TaCW` | definitions, theorems or proofs |
| `ConLecheX86/Prove/F11/G0/StripModel.lean` | `Arena/StripTeleSpec` | one step of a walk over binders, as a definition, and its equation |
| `ConLecheX86/Prove/F9/PinView.lean` | `Arena/DefEqLeaves` | one general lemma on lists |

The other 8 follow con-agua in part: their own comments said so and no whole passage was found, or the readers did not
agree whether its text stands in them: `ConLecheX86/F2/Prove/F11/Drv/CheckBlockPassModel.lean`,
`ConLecheX86/F2/Prove/F5c/LiftIlpX.lean`, `ConLecheX86/F2/Prove/Lvl/LeqModel.lean`, `ConLecheX86/M3k/LevelsKeep.lean`,
`ConLecheX86/M5/LinkEntries.lean`, `ConLecheX86/Prove/F11/Blk/LevelsLive.lean`, `ConLecheX86/Prove/F7/IotaRecB.lean`,
`ConLecheX86/Prove/Store/Views.lean`.

The repositories of con-leche, con-ron and con-agua have no NOTICE file, and their Lean files carry no copyright line;
nothing of that kind was taken out here.

The export that `check.sh` makes holds declarations of Lean's library, of con-leche, of Kraken and of this
repository's own proofs as kernel terms. It is made on your machine and is not part of the repository; whoever passes
it on passes these licences on with it.

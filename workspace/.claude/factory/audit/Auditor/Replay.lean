import Lean.Replay
import Auditor.Load
import Auditor.Report

/-!
`replay`: Lean's kernel checks again every constant declared outside the toolchain.

A build can put a declaration into a module without the kernel ever seeing it (the option
`debug.skipKernelTC`, or meta-code that adds declarations unchecked). Such a theorem has the right
type and no axiom, and only a second kernel pass rejects it.
-/

namespace Auditor
open Lean

/--
Starts from an environment that holds toolchain modules only and sends every constant of every
other loaded module (component, kit, and any unlisted one) through the kernel, in dependency order.
Constants are therefore checked against each other as replayed, not as found in the files.

Lean lets two modules declare the same theorem (it generates lemmas such as `f.eq_1` on demand,
in whichever module first needs them). For such a name the version replayed is the one the loaded
environment keeps, which is the one every other check reads. If the toolchain declares the name
too, the other checks read the toolchain's version; the component's own version is still sent to
the kernel, which lets it pass only as a theorem with the very same statement.
-/
def checkReplay (l : Loaded) (tags : Array (String × String)) : IO Line := do
  let id := "replay"
  let mut constants : Std.HashMap Name ConstantInfo := {}
  let mut base : Array Name := #[]
  let mut componentCount := 0
  let mut otherCount := 0
  let mut skipped := 0
  let mut repeated := 0
  for m in l.moduleNames do
    if l.inToolchain.contains m then continue
    let some data := l.dataOf m | continue
    for imp in l.importsOf m do
      if l.inToolchain.contains imp && !base.contains imp then base := base.push imp
    for name in data.constNames, own in data.constants do
      if constants.contains name then
        repeated := repeated + 1
        continue
      let some kept := l.env.find? name
        | return { id, ok := false, detail := s!"module {m} lists constant {name}, which the loaded environment does not hold" }
      let ci := if l.toolchainVersion.contains name then own else kept
      constants := constants.insert name ci
      -- The kernel has no notion of unsafe or partial constants being correct; `flags` reports them.
      if ci.isUnsafe || ci.isPartial then skipped := skipped + 1
      if l.request.componentModules.contains m then componentCount := componentCount + 1
      else otherCount := otherCount + 1
  match ← importAsData base tags with
  | .error e => return { id, ok := false, detail := s!"the toolchain modules could not be loaded on their own: {e}" }
  | .ok baseEnv =>
    try
      discard <| baseEnv.toKernelEnv.replay constants
      let twice := if repeated == 0 then "" else
        s!"; declarations that repeat a theorem another module already declares: {repeated} (the version the environment keeps is the one replayed)"
      let shared := if l.toolchainVersion.isEmpty then "" else
        s!"; theorems that repeat one of the toolchain's, statement and all: {l.toolchainVersion.size} (the toolchain's version is the one the other checks read)"
      return { id, ok := true,
               detail := s!"the kernel accepted again {constants.size - skipped} of the {constants.size} constants declared outside the toolchain ({componentCount} in component modules, {otherCount} in kit modules); the other {skipped} are unsafe or partial, which the kernel does not check{twice}{shared}" }
    catch e =>
      return { id, ok := false, detail := s!"the kernel rejected a declaration: {scrubPaths tags (toString e)}" }

end Auditor

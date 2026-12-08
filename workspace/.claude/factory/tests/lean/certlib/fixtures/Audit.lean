/-
Test probe, not the kit's auditor. It reads compiled modules as data and prints, for each
constant asked about, its kind, its universe parameters, its type as a structural term and
the axioms it rests on. The tests compare those with what they expect.

It loads with `loadExts := false`, so no code from the loaded modules runs, and it walks
terms itself for axioms instead of asking `#print axioms`, which reads a table a module
can forge.

Usage: lean --run Audit.lean <module,module,...> const <name>... | prefix <moduleRoot>
-/
import Lean

open Lean

/-- A term printed so that two terms print alike exactly when they are the same term. -/
partial def render : Expr → String
  | .bvar i => s!"(bvar {i})"
  | .fvar id => s!"(fvar {id.name})"
  | .mvar id => s!"(mvar {id.name})"
  | .sort l => s!"(sort {l})"
  | .const n ls => s!"(const {n} {ls})"
  | .app f a => s!"(app {render f} {render a})"
  | .lam _ t b bi => s!"(lam {repr bi} {render t} {render b})"
  | .forallE _ t b bi => s!"(pi {repr bi} {render t} {render b})"
  | .letE _ t v b _ => s!"(let {render t} {render v} {render b})"
  | .lit (.natVal n) => s!"(nat {n})"
  | .lit (.strVal s) => s!"(str {s.quote})"
  | .mdata _ e => render e
  | .proj s i e => s!"(proj {s} {i} {render e})"

structure Walk where
  visited : NameSet := {}
  axioms : NameSet := {}
  missing : NameSet := {}

partial def walk (env : Environment) (c : Name) : StateM Walk Unit := do
  if (← get).visited.contains c then return
  modify fun s => { s with visited := s.visited.insert c }
  let go (e : Expr) : StateM Walk Unit := e.getUsedConstants.forM (walk env)
  match env.find? c with
  | some (.axiomInfo v) =>
    modify fun s => { s with axioms := s.axioms.insert c }
    go v.type
  | some (.defnInfo v) => go v.type *> go v.value
  | some (.thmInfo v) => go v.type *> go v.value
  | some (.opaqueInfo v) => go v.type *> go v.value
  | some (.quotInfo _) => pure ()
  | some (.ctorInfo v) => go v.type
  | some (.recInfo v) => go v.type
  | some (.inductInfo v) => go v.type *> v.ctors.forM (walk env)
  | none => modify fun s => { s with missing := s.missing.insert c }

def sorted (s : NameSet) : Json :=
  Json.arr ((s.toArray.qsort Name.lt).map fun n => Json.str (toString n))

def kindOf : ConstantInfo → String
  | .axiomInfo _ => "axiom"
  | .defnInfo _ => "def"
  | .thmInfo _ => "theorem"
  | .opaqueInfo _ => "opaque"
  | .quotInfo _ => "quot"
  | .inductInfo _ => "inductive"
  | .ctorInfo _ => "constructor"
  | .recInfo _ => "recursor"

def reportConst (env : Environment) (c : Name) : IO Unit := do
  match env.find? c with
  | none => IO.println (Json.mkObj [("name", toString c), ("found", false)]).compress
  | some ci =>
    let (_, w) := (walk env c).run {}
    IO.println (Json.mkObj [
      ("name", toString c), ("found", true), ("kind", kindOf ci),
      ("levelParams", Json.arr (ci.levelParams.toArray.map fun n => Json.str (toString n))),
      ("type", render ci.type), ("axioms", sorted w.axioms), ("missing", sorted w.missing)]).compress

/-- Every constant declared in a module whose name starts with `root`, walked together. -/
def reportPrefix (env : Environment) (root : Name) : IO Unit := do
  let mut all : Walk := {}
  let mut constants := 0
  let mut modules : Array String := #[]
  for mod in env.header.moduleNames, data in env.header.moduleData do
    if root.isPrefixOf mod then
      modules := modules.push (toString mod)
      for c in data.constNames do
        constants := constants + 1
        all := ((walk env c).run all).2
  IO.println (Json.mkObj [
    ("prefix", toString root), ("modules", toJson (modules.qsort (· < ·))),
    ("constants", toJson constants), ("axioms", sorted all.axioms),
    ("missing", sorted all.missing)]).compress

def main (args : List String) : IO UInt32 := do
  match args with
  | mods :: mode :: rest =>
    initSearchPath (← findSysroot)
    let imports : Array Import :=
      (mods.splitOn ",").toArray.map fun m => { module := m.toName }
    let env ← importModules imports {} (trustLevel := 0) (loadExts := false)
    match mode with
    | "const" => rest.forM fun n => reportConst env n.toName
    | "prefix" => rest.forM fun n => reportPrefix env n.toName
    | _ => IO.eprintln "mode must be const or prefix"; return 2
    return 0
  | _ =>
    IO.eprintln "usage: Audit.lean <module,module,...> const <name>... | prefix <root>..."
    return 2

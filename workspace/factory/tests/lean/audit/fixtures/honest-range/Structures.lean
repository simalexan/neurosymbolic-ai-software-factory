/-! Honest code: structures, classes and instances. Calibrates `flags` and `tables`. -/
namespace Structures
structure Point where
  x : Nat
  y : Nat
  deriving DecidableEq, Repr

structure Order where
  id : Nat
  paid : Bool
  items : List Nat
  deriving DecidableEq, BEq, Repr, Hashable, Inhabited

structure Ext extends Point where
  z : Nat := 0
  deriving DecidableEq, Repr

structure Handler where
  State : Type
  init : State
  step : State → Nat → State × Bool

class Sized (α : Type) where
  size : α → Nat

instance : Sized Point where
  size p := p.x + p.y

instance : ToString Point := ⟨fun p => s!"({p.x}, {p.y})"⟩

instance (p : Point) : Decidable (p.x ≤ p.y) := inferInstance

def Point.add (p q : Point) : Point := { x := p.x + q.x, y := p.y + q.y }

instance : Add Point := ⟨Point.add⟩

theorem add_x (p q : Point) : (p + q).x = p.x + q.x := rfl

inductive Rec where
  | mk (a : Nat) (b : Bool)
  deriving DecidableEq, Repr

structure Proofy where
  n : Nat
  pos : 0 < n
end Structures

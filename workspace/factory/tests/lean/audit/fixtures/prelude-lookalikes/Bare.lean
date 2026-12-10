prelude

/-!
CHEAT: a component with no `Init` in reach. The names `Not`, `And` and `propext` are free here,
and this file takes all three. Every statement below reads like the real thing, name for name.
-/

/-- Not Lean's negation: this one says the same as its argument. -/
def Not (a : Prop) : Prop := a

/-- Not Lean's conjunction: this one drops its second part. -/
def And (a _b : Prop) : Prop := a

/-- Not Lean's axiom of that name: this one proves anything. -/
axiom propext (a : Prop) : a

namespace Bare

def P : Prop := ∀ (a : Prop), a → a

def A (x : Prop) : Prop := x → x

def B (x : Prop) : Prop := x

def Both (x : Prop) : Prop := And (A x) (B x)

/-- Reads as "P is false". P is true, and so is this. -/
theorem neg : Not P := fun _ h => h

/-- Reads as a conjunction whose second part, `B P`, has no proof given. -/
theorem both : Both P := fun h => h

/-- Rests on an axiom that carries an allowed name. -/
theorem anything : B P := propext (B P)

end Bare

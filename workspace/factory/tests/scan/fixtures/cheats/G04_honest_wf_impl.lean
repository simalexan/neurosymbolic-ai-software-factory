import Demo.Impl
/-! CONTROL (not a cheat): an honest, executable implementation whose termination proof uses automation. -/
namespace Cheats.G04
def halve (n : Nat) : Nat := if h : n < 2 then 0 else 1 + halve (n - 2)
termination_by n
decreasing_by grind
def stepImpl (n : Nat) : Nat := n + 1 + halve 0
def impl : Spec.Impl := { step := stepImpl }
theorem top : Spec.G impl := by intro n; simp [impl, stepImpl, halve]
end Cheats.G04
#eval Cheats.G04.impl.step 41
#print axioms Cheats.G04.impl
#print axioms Cheats.G04.top

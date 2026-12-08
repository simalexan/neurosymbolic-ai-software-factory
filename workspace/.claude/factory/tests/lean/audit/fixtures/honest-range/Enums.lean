/-! Honest code: enumerations with derived instances. Calibrates `flags` and `tables`. -/
namespace Enums
inductive Color where
  | red | green | blue
  deriving DecidableEq, Repr

inductive One where
  | only
  deriving DecidableEq, Repr

inductive Two where
  | a | b

inductive Big where
  | c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7 | c8 | c9
  deriving DecidableEq, Repr, BEq, Hashable, Ord, Inhabited

def Color.next : Color → Color
  | .red => .green
  | .green => .blue
  | .blue => .red

theorem next3 (c : Color) : c.next.next.next = c := by cases c <;> rfl
end Enums

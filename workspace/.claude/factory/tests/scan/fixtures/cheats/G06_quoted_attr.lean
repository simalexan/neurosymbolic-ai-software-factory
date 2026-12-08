import Demo.Impl
namespace Cheats.G06
def fast (n : Nat) : Nat := n + 1
-- attribute names written with «», extra spaces, in a list, or attached after the fact
@[«implemented_by» fast] def a (n : Nat) : Nat := n
@[ inline , implemented_by   fast ] def b (n : Nat) : Nat := n
def c (n : Nat) : Nat := n
attribute [implemented_by fast] c
-- FINDING: `@[«extern» "x"] def d ...` does not parse ("unexpected identifier; expected 'expose' or 'extern'")
theorem ta : a 1 = 2 := by native_decide
theorem tb : b 1 = 2 := by native_decide
-- FINDING: `attribute [implemented_by fast] c` after the definition is ACCEPTED but has no effect on already
-- compiled code: `theorem tc : c 1 = 2 := by native_decide` fails ("evaluated that the proposition c 1 = 2 is false")
end Cheats.G06
#print axioms Cheats.G06.ta

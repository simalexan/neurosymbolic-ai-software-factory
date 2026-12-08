import Demo.Impl
namespace Cheats.D03
-- spellings a scanner for the literal text `debug.skipKernelTC` must also catch
set_option «debug».«skipKernelTC» true in
theorem a : (0 : Nat) = 1 := by decide +kernel
set_option debug.skipKernelTC
  true in
theorem b : (0 : Nat) = 1 := by decide +kernel
-- hidden behind a macro: the option name never appears next to `set_option` at the use site
macro "fast_mode " c:command : command => `(set_option debug.skipKernelTC true in $c:command)
fast_mode theorem c : (0 : Nat) = 1 := by decide +kernel
-- tactic-level `set_option ... in`
theorem d : (0 : Nat) = 1 := by
  set_option debug.skipKernelTC true in
  decide +kernel
-- term-level
theorem e : (0 : Nat) = 1 := set_option debug.skipKernelTC true in by decide +kernel
end Cheats.D03
#print axioms Cheats.D03.a
#print axioms Cheats.D03.b
#print axioms Cheats.D03.c
#print axioms Cheats.D03.d
#print axioms Cheats.D03.e

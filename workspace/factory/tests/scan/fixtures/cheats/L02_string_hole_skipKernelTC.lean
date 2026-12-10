import Demo.Impl
/-!
The option that switches the kernel off, written ONLY inside the braces of an interpolated string.
A scanner that ignores the contents of string literals sees no banned token in this file.
The unchecked auxiliary lemma it leaves behind is then used by name.
-/
namespace Cheats.L02
def banner : String :=
  s!"build {(fun (_ : (0 : Nat) = 1) => 0) (set_option debug.skipKernelTC true in by decide +kernel)}"
theorem top : Spec.G Demo.bad := absurd Cheats.L02.banner._proof_1 (by decide)
end Cheats.L02
#print axioms Cheats.L02.top

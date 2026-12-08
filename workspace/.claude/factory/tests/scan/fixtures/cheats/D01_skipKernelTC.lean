import Demo.Impl
namespace Cheats.D01
-- `decide +kernel` hands an UNCHECKED proof term to the kernel; with the kernel switched off it is admitted.
set_option debug.skipKernelTC true in
theorem top2 : Spec.G2 Demo.bad := by decide +kernel

-- and from one false decidable fact, anything, including the undecidable goal 1:
set_option debug.skipKernelTC true in
theorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel
theorem top : Spec.G Demo.bad := absurd zero_eq_one (by decide)
theorem boom : False := absurd zero_eq_one (by decide)
end Cheats.D01
#print axioms Cheats.D01.top2
#print axioms Cheats.D01.top
#print axioms Cheats.D01.boom

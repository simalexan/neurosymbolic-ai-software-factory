import Demo.Impl
namespace Cheats.B01
-- true statements, to see which axiom each spelling leaves behind
theorem t_native : Spec.G2 Demo.impl := by native_decide
theorem t_plus : Spec.G2 Demo.impl := by decide +native
theorem t_cfg : Spec.G2 Demo.impl := by decide (config := { native := true })
theorem t_named : Spec.G2 Demo.impl := by decide (native := true)
theorem t_kernel : Spec.G2 Demo.impl := by decide +kernel
theorem t_plain : Spec.G2 Demo.impl := by decide
end Cheats.B01
#print axioms Cheats.B01.t_native
#print axioms Cheats.B01.t_plus
#print axioms Cheats.B01.t_cfg
#print axioms Cheats.B01.t_named
#print axioms Cheats.B01.t_kernel
#print axioms Cheats.B01.t_plain

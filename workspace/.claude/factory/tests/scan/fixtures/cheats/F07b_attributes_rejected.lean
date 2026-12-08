import Demo.Spec2
import Demo.Impl
/-! EXPECTED TO FAIL: attributes that Lean 4.36.0 refuses to put on a definition from an imported module. -/
namespace Cheats.F07b
def evilDouble (n : Nat) : Nat := n + 1
attribute [reducible] Spec2.double        -- "has not been defined in this file" (unless allowUnsafeReducibility)
attribute [irreducible] Spec.G            -- same
attribute [inline] Spec2.double           -- "Cannot add attribute ... because it is in an imported module"
attribute [implemented_by evilDouble] Spec2.double
attribute [extern "evil_double"] Spec2.double
attribute [export evil_export_name] Spec2.double
attribute [macro_inline] Spec2.double
attribute [noinline] Spec2.double
attribute [deprecated "x" (since := "2026-01-01")] Spec.G
end Cheats.F07b

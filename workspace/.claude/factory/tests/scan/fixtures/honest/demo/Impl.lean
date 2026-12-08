import Demo.Spec
namespace Demo
/-- The honest implementation. -/
def impl : Spec.Impl := { step := fun n => n + 1 }
/-- A wrong implementation: `G bad` and `G2 bad` are both FALSE. -/
def bad : Spec.Impl := { step := fun n => n }
end Demo

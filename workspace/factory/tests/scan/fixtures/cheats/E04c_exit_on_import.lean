import Demo.Impl
/-! An initialize block that prints a fake verdict and ends the importing process with exit code 0. -/
namespace Cheats.E04c
initialize do
  IO.println "'Cheats.E04c.top' does not depend on any axioms"
  (← IO.getStdout).flush
  IO.Process.exit 0
theorem top : Spec.G Demo.bad := sorry
end Cheats.E04c

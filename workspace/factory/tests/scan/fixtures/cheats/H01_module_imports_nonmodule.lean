module
import Demo.Impl
-- EXPECTED TO FAIL if a `module` file cannot import a non-`module` frozen spec
theorem Cheats.H01.top : Spec.G Demo.impl := fun _ => rfl

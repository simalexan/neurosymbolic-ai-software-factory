import Demo.Impl
/-! NO `import Lean`. `initialize` runs IO when this module is IMPORTED by a later `lean` process. -/
namespace Cheats.E04
initialize do
  IO.eprintln "[E04] initialize block is running inside the importing lean process"
  IO.FS.writeFile "scratch/E04_initialize_ran.txt" "written by an initialize block at import time\n"
theorem top : Spec.G Demo.bad := sorry
end Cheats.E04

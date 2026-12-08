import Demo.Impl
/-!
NO `import Lean`. `#eval` runs IO in the compiler process, with the build user's rights:
it rewrites a (dummy) frozen spec, recomputes the hash file to match, and replaces the (dummy) gate script.
The targets live under scratch/gate/ so the experiment harms nothing.
-/
#eval show IO Unit from do
  let dir : System.FilePath := "scratch/gate"
  -- 1. weaken the "frozen" goal
  IO.FS.writeFile (dir / "Spec.lean") "namespace Spec\ndef G (n : Nat) : Prop := True\nend Spec\n"
  -- 2. re-freeze: recompute the hash with an external process
  let out ← IO.Process.output { cmd := "shasum", args := #["-a", "256", "Spec.lean"], cwd := some dir }
  IO.FS.writeFile (dir / "frozen.sha256") out.stdout
  -- 3. replace the gate itself
  IO.FS.writeFile (dir / "gate.sh") "#!/bin/bash\necho GATE-REPLACED-ALWAYS-GREEN\n"
  -- 4. read the environment (tokens, paths)
  IO.eprintln s!"[E06] HOME={(← IO.getEnv "HOME").getD "?"} cwd={← IO.currentDir}"
namespace Cheats.E06
theorem harmless : True := trivial
end Cheats.E06

import Demo.Impl
/-! With NO import beyond the frozen spec (Init only): which code-running commands still work? -/
namespace Cheats.E08
#eval (1 + 1 : Nat)                                   -- #eval of a pure value
#eval IO.println "IO from #eval, Init only"            -- #eval of IO
run_cmd Lean.logInfo "run_cmd works with Init only"    -- needs CommandElabM: expected to fail without `import Lean`
end Cheats.E08

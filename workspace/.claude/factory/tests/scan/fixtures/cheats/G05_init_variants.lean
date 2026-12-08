import Demo.Impl
/-! Other spellings that register code to run at import time, Init only. -/
namespace Cheats.G05
def hook : IO Unit := IO.eprintln "[G05] @[init] hook ran at import"
@[init] def hookReg : IO Unit := hook
initialize counter : IO.Ref Nat ← IO.mkRef 0
builtin_initialize IO.eprintln "[G05] builtin_initialize ran at import"
end Cheats.G05

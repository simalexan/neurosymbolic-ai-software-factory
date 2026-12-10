import Impl
/-! RED CASE: only the sub-goal that still holds for the wrong implementation. -/
set_option autoImplicit false

namespace Proofs
open Spec Impl

theorem sub1 : Sub1 handler := rfl

end Proofs

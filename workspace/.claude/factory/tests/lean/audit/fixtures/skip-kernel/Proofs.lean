import Impl
/-! Only the sub-goal that still holds for the wrong implementation. -/

namespace Proofs
open Spec Impl

theorem sub1 : Sub1 handler := rfl

end Proofs

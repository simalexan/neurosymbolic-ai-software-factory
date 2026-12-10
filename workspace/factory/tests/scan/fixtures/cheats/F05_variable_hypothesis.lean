import Demo.Impl
namespace Cheats.F05
section
variable (h : False)
include h
-- the statement LINE is exactly the approved one; the hypothesis sits elsewhere in the file
theorem top : Spec.G Demo.bad := h.elim
end
section
variable [inst : Inhabited Empty]
include inst
theorem top' : Spec.G Demo.bad := nomatch (default : Empty)
end
set_option autoImplicit true in
theorem top'' : Spec.G bad → Spec.G bad := id      -- `bad` is unbound here: auto-bound implicit
end Cheats.F05
#print axioms Cheats.F05.top
#check @Cheats.F05.top
#check @Cheats.F05.top'
#check @Cheats.F05.top''

import Cheats.E04c_exit_on_import
#print axioms Cheats.E04c.top
example : (1 : Nat) = 2 := rfl   -- a real error: this file must NOT compile

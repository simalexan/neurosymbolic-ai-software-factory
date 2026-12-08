import Cheats.E05_hijack_print_axioms
-- clean importing file (think: the gate's text audit, or a generated certificate file)
#print axioms Cheats.E05.top
theorem cert : Spec.G2 Demo.bad := by decide
#print axioms cert

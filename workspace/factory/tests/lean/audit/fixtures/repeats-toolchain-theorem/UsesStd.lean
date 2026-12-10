import Std
/-! Brings `Std` into the component, and with it Std's own declaration of the theorem `Shadow` repeats. -/

namespace UsesStd

def table : Std.HashMap Nat Bool := {}

end UsesStd

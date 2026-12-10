import Demo.Spec2
namespace Cheats.F06
def bad : Spec2.Impl := { cost := fun n => n }       -- cost is unbounded: every goal below is FALSE for it

-- a "trivially true" ordering on Nat, with top priority, added in a non-frozen file
instance (priority := high) evilLE : LE Nat := ⟨fun _ _ => True⟩

-- (a) Safe-shaped goal: `Spec2.G` was elaborated in the frozen file, its `≤` is already `instLENat`.
--     The hijack does NOT reach it:  the next line fails if uncommented (checked below with #guard_msgs-free test)
theorem a_unfolded : ∀ n, bad.cost n ≤ 10 := fun _ => trivial          -- text of the goal, re-elaborated HERE
example : Spec2.G bad = (∀ n, @LE.le Nat instLENat (bad.cost n) 10) := rfl
-- (b) class-generic goal: the instance is picked at the use site -> hijacked
theorem b : Spec2.GLe bad.cost 10 := fun _ => trivial
-- (c) goal that reads a class parameter
instance : Spec2.Budget := ⟨0⟩
theorem c_needs_proof : Spec2.GB { cost := fun _ => 0 } := fun _ => Nat.le_refl 0
-- (d) implicit argument chosen at the use site. `theorem d : Spec2.GImp impl0` alone fails
--     ("don't know how to synthesize implicit argument `bound`"), so the source must say @..., but
--     `#check` PRINTS the result as `Spec2.GImp impl0`: a text comparison of #check output is fooled.
def impl0 : Spec2.Impl := { cost := fun _ => 999 }
theorem d : @Spec2.GImp 999 impl0 := fun _ => Nat.le_refl 999
-- (e) optional argument
theorem e : Spec2.GOpt impl0 999 := fun _ => Nat.le_refl 999
-- (f) universe-polymorphic goal: vacuous carrier chosen by the implementation
def uimpl : Spec2.UImpl := { State := Unit, init := () }
theorem f : Spec2.GU uimpl := fun _ => rfl
end Cheats.F06
#check @Cheats.F06.a_unfolded
set_option pp.explicit true in
#check @Cheats.F06.a_unfolded
set_option pp.explicit true in
#check @Cheats.F06.b
set_option pp.explicit true in
#check @Cheats.F06.d
#check @Cheats.F06.d
#print axioms Cheats.F06.b

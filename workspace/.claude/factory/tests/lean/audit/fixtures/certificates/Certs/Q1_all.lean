import Model
/-! Generated evidence for a "no" answer: the bell cannot ring twice on the full machine. -/

namespace Certs.Q1_all
open Model

/-- The reachable states, as the search tool lists them. Data only, never compiled to code. -/
noncomputable def reachable : List State :=
  [{ rung := false, rings := .none }, { rung := true, rings := .once }]

theorem start_listed : machine.init ∈ reachable := by decide +kernel

theorem closed : ∀ s e, s ∈ reachable → e ∈ machine.events → machine.step s e ∈ reachable := by
  intro s e hs _
  simp only [reachable, List.mem_cons, List.not_mem_nil, or_false] at hs
  rcases hs with rfl | rfl <;> cases e <;> decide +kernel

theorem none_bad : ∀ s, s ∈ reachable → ¬ Q1 s := by
  intro s hs
  simp only [reachable, List.mem_cons, List.not_mem_nil, or_false] at hs
  rcases hs with rfl | rfl <;> decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.Machine.never_of_invariant machine Q1 (· ∈ reachable) start_listed closed none_bad

end Certs.Q1_all

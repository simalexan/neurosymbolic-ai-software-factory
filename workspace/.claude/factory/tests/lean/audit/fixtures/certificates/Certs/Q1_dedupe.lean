import Model
/-! Generated evidence for a "yes" answer: without the dedupe rule the bell can ring twice. -/

namespace Certs.Q1_dedupe
open Model

/-- The shortest order of events the search tool found. -/
noncomputable def trace : List Event := [.press, .press]

theorem answer_yes : Factory.Machine.Sometimes Model.without_dedupe Model.Q1 :=
  Factory.Machine.sometimes_of_trace without_dedupe Q1 trace (by decide +kernel) (by decide +kernel)

end Certs.Q1_dedupe

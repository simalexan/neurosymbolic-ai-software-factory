import Factory
import Model

namespace Certs.Q1_dedupe

noncomputable def trace : List (Model.Event × Model.State) :=
  [(Model.Event.press, { memory := true, rings := 1, arrived := true, pressed := true }),
   (Model.Event.press, { memory := true, rings := 2, arrived := true, pressed := true })]

theorem trace_ok : Factory.checkSometimes Model.without_dedupe Model.Q1 trace = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_dedupe Model.Q1 :=
  Factory.sometimes_of_checkSometimes Model.without_dedupe Model.Q1 trace trace_ok

end Certs.Q1_dedupe

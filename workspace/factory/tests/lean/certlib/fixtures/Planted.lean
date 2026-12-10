/-
Certificates and traces with one planted fault each, for the machine in Model.lean.

This module is accepted: it only defines the wrong evidence and has Lean prove that the
checker answers `false` on it, and which part of the check fails. The modules under
Faults/ each claim `true` for one of them and must not compile.
-/
import Factory
import Model
import Certs.Q1_all
import Certs.Q1_once

namespace Planted

/-- A reachable state left off the list: row 5 is gone, rows 3 and 4 still name it. -/
noncomputable def missingState : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
      Factory.Tree.leaf)
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      Factory.Tree.leaf))

theorem missingState_rejected :
    Factory.checkNever Model.machine Model.Q1 missingState = false := by decide +kernel

/-- A wrong successor index: row 1 says `ring` leads to row 4. Lean's step leads to row 3. -/
noncomputable def wrongSuccessor : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 4, 4])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [5, 5, 3])
        Factory.Tree.leaf))
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      Factory.Tree.leaf))

theorem wrongSuccessor_rejected :
    Factory.checkNever Model.machine Model.Q1 wrongSuccessor = false := by decide +kernel

theorem wrongSuccessor_start_passes :
    Factory.checkStart Model.machine wrongSuccessor = true := by decide +kernel

/-- A row that lists two successors for three events: the step on `toggle` is unchecked. -/
noncomputable def shortRow : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [5, 5, 3])
        Factory.Tree.leaf))
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      Factory.Tree.leaf))

theorem shortRow_rejected :
    Factory.checkNever Model.machine Model.Q1 shortRow = false := by decide +kernel

/-- Has the bell rung? True of rows 3 and 5 of the honest list in Certs/Q1_all.lean. -/
abbrev Rang (s : Model.State) : Prop := s.rings ≥ 1

/-- A bad state on the list: the list is closed and starts right, and two of its states are
bad for the question asked. -/
theorem badStateListed_rejected :
    Factory.checkNever Model.machine Rang Certs.Q1_all.cert = false := by decide +kernel

theorem badStateListed_closed :
    Factory.checkClosed Model.machine Certs.Q1_all.cert = true := by decide +kernel

theorem badStateListed_someBad :
    Factory.checkNoneBad Rang Certs.Q1_all.cert = false := by decide +kernel

/-- A wrong start state: the four states with the button pressed. The list is closed under
every event and none of its states is bad, and it does not hold the machine's start. -/
noncomputable def wrongStart : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [3, 3, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 1, light := false } [1, 1, 3])
      Factory.Tree.leaf)
    (Factory.Row.mk { pressed := true, rings := 0, light := false } [0, 1, 2])
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { pressed := true, rings := 0, light := true } [2, 3, 0])
      Factory.Tree.leaf))

theorem wrongStart_rejected :
    Factory.checkNever Model.machine Model.Q1 wrongStart = false := by decide +kernel

theorem wrongStart_rows_pass :
    Factory.checkRows Model.machine Model.Q1 wrongStart wrongStart = true := by decide +kernel

theorem wrongStart_start_fails :
    Factory.checkStart Model.machine wrongStart = false := by decide +kernel

/-- A trace with a wrong step: one `ring` cannot take the count from 0 to 2. -/
noncomputable def wrongStep : List (Model.Event × Model.State) :=
  [(Model.Event.press, { pressed := true, rings := 0, light := false }),
   (Model.Event.ring, { pressed := true, rings := 2, light := false })]

theorem wrongStep_rejected :
    Factory.checkSometimes Model.without_once Model.Q1 wrongStep = false := by decide +kernel

/-- A trace that does not end in a bad state: every step is right and it stops one short. -/
noncomputable def notBadAtEnd : List (Model.Event × Model.State) :=
  [(Model.Event.press, { pressed := true, rings := 0, light := false }),
   (Model.Event.ring, { pressed := true, rings := 1, light := false })]

theorem notBadAtEnd_rejected :
    Factory.checkSometimes Model.without_once Model.Q1 notBadAtEnd = false := by decide +kernel

/-- The same machine in a world that only presses the button. -/
def pressOnly : Factory.Machine Model.State Model.Event :=
  { init := Model.start, step := Model.step false, events := [Model.Event.press] }

/-- A trace with an event the machine does not list: the honest trace of Certs/Q1_once.lean
replays step for step, and `ring` is not among the events of `pressOnly`. -/
theorem eventNotListed_rejected :
    Factory.checkSometimes pressOnly Model.Q1 Certs.Q1_once.trace = false := by decide +kernel

end Planted

-- GENERATED evidence for a "yes" answer. Shape recommended for the kit. Never edited by hand.
-- Question: can an order be fulfilled and seen?   Tool answer: YES, in 3 events.
import template.Model
open Cert
namespace Template.Q2

/-- The tool's trace: each event with the state it leads to (Lean re-computes every state). -/
noncomputable def trace : List (Ev × S) := [
  (.pay,     { phase := .paid, fulfilled := false, seen := 0 }),
  (.fulfil,  { phase := .paid, fulfilled := true,  seen := 0 }),
  (.deliver, { phase := .paid, fulfilled := true,  seen := 1 })]

theorem trace_ok : replaySteps M FulfilledAndSeen M.init trace = true := by decide +kernel

theorem sometimes_fulfilledAndSeen : M.Sometimes FulfilledAndSeen :=
  sometimes_of_replaySteps M FulfilledAndSeen trace trace_ok

end Template.Q2

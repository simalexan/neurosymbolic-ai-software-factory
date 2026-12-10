-- GENERATED evidence for a "no" answer. Shape recommended for the kit. Never edited by hand.
-- Question: can an order be fulfilled without being paid?   Tool answer: NO (6 reachable states).
import template.Model
open Cert
namespace Template.Q1

/-- Reachable states in search order as a Braun tree (index 0 = root = start state; index i ≥ 1
lives in the left subtree at (i-1)/2 if i is odd, in the right subtree at (i-2)/2 if even).
Each row: the state, then for each event of `M.events` in order the index of the successor. -/
noncomputable def cert : Tree (Row S) :=
  (Tree.node
    (Tree.node
      (Tree.node Tree.leaf (Row.mk { phase := .paid, fulfilled := false, seen := 1 } [3, 5, 3]) Tree.leaf)
      (Row.mk { phase := .paid, fulfilled := false, seen := 0 } [1, 4, 3])
      (Tree.node Tree.leaf (Row.mk { phase := .paid, fulfilled := true, seen := 1 } [5, 5, 5]) Tree.leaf))
    (Row.mk { phase := .created, fulfilled := false, seen := 0 } [1, 0, 2])
    (Tree.node
      (Tree.node Tree.leaf (Row.mk { phase := .paid, fulfilled := true, seen := 0 } [4, 4, 5]) Tree.leaf)
      (Row.mk { phase := .created, fulfilled := false, seen := 1 } [3, 2, 2])
      Tree.leaf))

/-- Lean's own `step`, start state and predicate against the tool's list. Kernel only. -/
theorem cert_ok : checkTreeK M FulfilledUnpaid cert = true := by decide +kernel

/-- The answer, for every list of events drawn from `M.events`, however long. -/
theorem never_fulfilledUnpaid : M.Never FulfilledUnpaid :=
  never_of_checkTreeK M FulfilledUnpaid cert cert_ok

/-- ... and, because `events` is complete, for every list of events at all. -/
theorem never_fulfilledUnpaid_all (es : List Ev) : ¬ FulfilledUnpaid (M.run M.init es) :=
  never_fulfilledUnpaid.all_lists events_complete es

end Template.Q1

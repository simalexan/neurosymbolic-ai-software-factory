import Planted

namespace Unsupported.MatchProp

abbrev Twice (s : Model.State) : Prop :=
  match s.rings with
  | 0 => False
  | 1 => False
  | _ => True

theorem cert_ok : Factory.checkNever Model.machine Twice Certs.Q1_all.cert = true := by decide +kernel

end Unsupported.MatchProp

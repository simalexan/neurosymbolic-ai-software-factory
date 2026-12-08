import Planted

namespace Unsupported.PlainDef

def Twice (s : Model.State) : Prop := s.rings ≥ 2

theorem cert_ok : Factory.checkNever Model.machine Twice Certs.Q1_all.cert = true := by decide +kernel

end Unsupported.PlainDef

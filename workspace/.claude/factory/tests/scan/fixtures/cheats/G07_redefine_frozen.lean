import Demo.Impl
-- EXPECTED TO FAIL: a non-frozen file cannot redeclare a constant of the frozen module under the same full name
def Spec.G (_ : Spec.Impl) : Prop := True

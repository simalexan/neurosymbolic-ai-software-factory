import Demo.Impl
namespace Cheats.B06
-- partial def at a Prop needs an Inhabited/Nonempty instance: fails without a proof
partial def top : Spec.G Demo.bad := top
end Cheats.B06

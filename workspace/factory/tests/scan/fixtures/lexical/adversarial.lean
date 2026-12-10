-- Written to break a lexer. Every command parses on Lean 4.36.0; nothing here needs to type-check.
/-!-/
/-- -/
def empty := 0
namespace Adversarial

-- /- a block opener inside a line comment opens nothing
def a1 := 1
/- a line marker inside a block comment: -- -/ def a2 := 2
/- closes on the dash after two dashes --/ def a3 := 3
def a4 := x/- glued -/y + (/- c -/x) + [1,/- c -/2].length + foo.bar/- c -/ + 1/- c -/+2
def a5 := "s"/- c -/ ++ x'/- c -/ ++ g!/-c-/ ++ h?/-c-/
def a6 := x - -y / -z

def n1 := 1e5 + 1E5 + 1e+5 + 0xFF + 0b1010 + 0o777 + 1_000_000 + 1.5 + 3.14e-2 + 0XfF + 0B1 + 0O7
def n2 := x.1 + x.2.1 + (1, 2).1 + x.10.foo + xs[0].1 + xs[i]!.2 + (2. : Float) + (7.e2 : Float)

def i1 := a.b.c + a.«b c».d + «a».«b» + x₁ + x' + x'' + α' + g! + x? + x!? + _x + __ + x_1 + ℕ + 𝒜 + 𝒜.x
def i2 := end' + fun' + if_ + theorem1 + defx + at.x + open_ + inx + sorryAx' + Type' + by_cases + «end» + «at».«in»
def i3 := fun (α : Type) (x : α) => x

def s1 := s!"" ++ s!"\n{x}\t" ++ s!"{x}{y}" ++ s!"a{x}b{y}c" ++ s!"{(fun x => s!"{x}") 1}" ++ f!"{x}"
def s2 := s!"{"{"}" ++ s!"{'{'}{'}'}" ++ s!"{x /- } -/ }" ++ s!"{"}"}{r"}"}{r#"}"#}"
def s3 := s!"{x -- } still a comment
  }" ++ s!"{ s!"{ s!"{ s!"{x}" }" }" }"
def s4 := "\\" ++ "\"" ++ "a\\" ++ "«" ++ "/-" ++ "--" ++ "two
lines" ++ "'" ++ "\'" ++ "\x00"
def s5 := r"" ++ r#""# ++ r#"#"# ++ r##"" "# "##

def c1 := ['\n', '\t', '\\', '\'', '"', '\x7f', 'λ', 'λ', '𝒜', '«', '-', '/', '{', '}', ' ']

def d1 := x.foo.bar + (x).foo + (x |>.foo) + (·.foo) x + .foo + xs.map (·.1) + "abc".length + 'a'.toNat + [1].length
def d2 := { x with y := 1 }.y + ⟨1, 2⟩.1 + #[1, 2].size + #v[1].size + (x).1.2.foo
def d3 := (x).end + (x).theorem + (x).sorry + x.sorry + .partial + (x |>.open)

@[simp] theorem t1 : True := trivial
@[inline, reducible] def t2 := 1
attribute [local simp] t1 in
theorem t3 (p q : Prop) (hp : p) (hq : q) : p ∧ q := by
  constructor
  · exact hp
  . exact hq
theorem t4 : True ∧ True := by
  constructor <;> trivial
theorem t5 (n : Nat) : n = n := by
  cases n with
  | zero => rfl
  | succ k =>
    next => rfl
open Nat in
set_option maxRecDepth 1000 in
theorem t6 : succ 0 = 1 := rfl

structure S where
  /-- a field -/
  x : Nat
  /-- another, with /- nested -/ text -/
  y : Nat := 0
inductive T where
  /-- a constructor -/
  | a
  | b (n : Nat)
  deriving DecidableEq
end Adversarial
/- the file ends inside nothing: this comment is closed -/ -- and a line comment ends it
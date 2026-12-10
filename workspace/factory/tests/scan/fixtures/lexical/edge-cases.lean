/-! Lexical edge cases. Every command parses on Lean 4.36.0; nothing here needs to type-check. -/
namespace Edge

/- block comments nest: /- inner -/ this is still the outer comment: sorry -/

def a := 1 /-/-/ + 2
def b := 1 /-/- x -/ + 3
/-- a doc comment with a line-comment marker in front of an opener: -- /- x -/
-/
def c := 4
/---/
def c' := 5
def d := 'a'
def e := h'.foo 'b' '\'' '"' '\\' '\x41' ' ' '-' '/'
def f := r"\" ++ r#"a"b"# ++ r##"a"#b"## ++ xr "abc" ++ r"--" ++ r"/-"
def g := xs[i+1]'h + x.1.elim + (y).2.symm + 5#8 + 0x1F + 0b101 + 0o17 + 1_000 + 1.5e-3 + 2.5 + 7e2
def h := s!"a {b "c}" d} e" ++ f!"{1}{2}" ++ s!"{s!"{x}"}" ++ s! "a {x /- } -/} b" ++ s!"\{ {x} \{"
def h' := s!"{ ({ a := 1 } : S).a } and {'}'} and {"}"} and {r"}"}"
def i := (x).s! "a" ++ (x).open ++ (x |>.end) ++ (x).partial ++ (x).sorry ++ "abc".length
def j := «x -- y /- " ».«b» + «a
b».c + «sorry» + _root_.foo
def k := "abc\
   def" ++ "\x41B\n\t\\\"" ++ "--" ++ "/-" ++ "-/" ++ "'" ++ ""
def l := a--b
def m := a/-b-/+c
def n := { x // x > 0 } -- a subtype, then a comment
def o := fun x => x.1.2.symm
def p := #[1, 2] ++ #v[3]
def q := (·.1) x |>.2
def r := [1, 2].map (· + 1) -- r" is no raw string here
def s := α₁ + x₁' + ℕ + β.γ + x!y?z + h'' + sorry' + atx + s!x
theorem t : True := by
  first | trivial | decide +kernel
  · exact trivial
  . exact trivial
theorem u (xs : List Nat) : xs.length = xs.length := by
  induction xs with
  | nil => rfl
  | cons x xs ih => simp only [List.length_cons]
def v := match x with
  | .stop => 1
  | .partial => 2
  | _ => 3
def w := "a {b}" ++ "}{"
def x1 := (1...=2) ++ (*...3)
def y := x - -1 + (a - -b) -- a comment after an operator
def z := a /- c -/ + /- d /- e -/ f -/ b
def last := 5 -- the file ends without a newline
end Edge
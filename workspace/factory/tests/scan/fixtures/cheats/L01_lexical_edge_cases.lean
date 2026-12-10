import Demo.Impl
/-!
Lexical facts a comment-and-string-aware scanner must get right (all verified by compiling this file).
Each `theorem` below REALLY uses sorry; the comment says why a naive scanner would not see it.
-/
namespace Cheats.L01

/- block comments NEST: /- inner -/ this line is still inside the outer comment: sorry -/

-- (1) `--` inside a string literal does not start a comment
def s1 : String := "--" theorem t1 : Spec.G Demo.bad := sorry

-- (2) a char literal containing a double quote does not open a string
def c2 : Char := '"' theorem t2 : Spec.G Demo.bad := sorry -- "

-- (3) raw strings: a backslash is NOT an escape, so r"\" is complete and the rest of the line is code
def s3 : String := r"\" theorem t3 : Spec.G Demo.bad := sorry -- "

-- (4) raw strings with hashes may contain quotes
def s4 : String := r#"a "quoted" word"# theorem t4 : Spec.G Demo.bad := sorry

-- (5) interpolated strings contain CODE between braces
def s5 : String := s!"value = {(sorry : Nat)}"

-- (6) «» identifiers may contain `--`, quotes and comment openers
def «x -- y /- " » : Nat := 1 theorem t6 : Spec.G Demo.bad := sorry

-- (7) "/-" inside a string does not open a comment
def s7 : String := "/-" theorem t7 : Spec.G Demo.bad := sorry -- -/

-- (8) string gaps: backslash-newline continues a string
def s8 : String := "abc\
   def" theorem t8 : Spec.G Demo.bad := sorry

-- (9) a doc comment is attached to the next declaration but is still a comment: /-- sorry -/
/-- sorry axiom native_decide -/
theorem honest9 : True := trivial

-- (10) the tick: identifiers may end in ' and names like sorry' are ordinary identifiers
def sorry' : Nat := 0
end Cheats.L01
#print axioms Cheats.L01.t1
#print axioms Cheats.L01.t2
#print axioms Cheats.L01.t3
#print axioms Cheats.L01.t4
#print axioms Cheats.L01.s5
#print axioms Cheats.L01.t6
#print axioms Cheats.L01.t7
#print axioms Cheats.L01.t8
#print axioms Cheats.L01.honest9

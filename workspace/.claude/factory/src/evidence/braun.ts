// Where each row of a certificate sits in the tree Lean looks it up in (lean/Factory/Tree.lean).
// Lean finds row i by this rule: index 0 is the root; an odd index i is in the left subtree at
// (i - 1) / 2; an even index i above 0 is in the right subtree at (i - 2) / 2.
//
// This is the only place the kit lays a tree out. A wrong layout cannot make a false answer
// pass: Lean looks rows up by its own rule and refuses a list it cannot find its way through.

/** A subtree: null is the empty tree, a node holds the index of the row at its root. */
export type Braun = null | { readonly left: Braun; readonly index: number; readonly right: Braun };

/**
 * The tree for rows 0 to n - 1. Called with `a` and `b` it is the subtree that holds the rows
 * a * m + b for m = 0, 1, 2, ...: its root is row b, its left subtree takes the odd m and its
 * right subtree the even m above 0.
 */
export function braun(n: number, a: number = 1, b: number = 0): Braun {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("the number of rows must be a whole number from 0 up");
  if (b >= n) return null;
  return { left: braun(n, 2 * a, a + b), index: b, right: braun(n, 2 * a, 2 * a + b) };
}

/** The subtrees whose root lies `depth` levels below the root of `tree`, left before right; empty ones are left out. */
export function subtreesAt(tree: Braun, depth: number): Exclude<Braun, null>[] {
  if (tree === null) return [];
  if (depth === 0) return [tree];
  return [...subtreesAt(tree.left, depth - 1), ...subtreesAt(tree.right, depth - 1)];
}

/** Above this many transitions (rows times events) a "no" certificate is written in chunks. From lean/README.md. */
export const CHUNK_ABOVE = 8000;
/** The most transitions one chunk is meant to hold. From lean/README.md. */
export const CHUNK_SIZE = 4000;

export function needsChunks(rows: number, events: number): boolean {
  return rows * events > CHUNK_ABOVE;
}

/** The smallest whole number d, 1 or more, with rows * events / 2^d at most CHUNK_SIZE. */
export function chunkDepth(rows: number, events: number): number {
  let depth = 1;
  while ((rows * events) / 2 ** depth > CHUNK_SIZE) depth += 1;
  return depth;
}

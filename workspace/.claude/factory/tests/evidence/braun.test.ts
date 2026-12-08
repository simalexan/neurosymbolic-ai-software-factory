// The layout of a certificate's tree: row i has to sit where Lean's lookup finds index i.
import assert from "node:assert/strict";
import { test } from "node:test";
import { braun, CHUNK_ABOVE, CHUNK_SIZE, chunkDepth, needsChunks, subtreesAt, type Braun } from "../../src/evidence/braun.ts";

/**
 * Lean's `Factory.Tree.lookup`, line for line (lean/Factory/Tree.lean): index 0 is the root;
 * index j + 1 is in the left subtree at j / 2 when j is even and in the right subtree at j / 2
 * when it is odd.
 */
function lookup(tree: Braun, i: number): number | undefined {
  if (tree === null) return undefined;
  if (i === 0) return tree.index;
  const j = i - 1;
  return j % 2 === 0 ? lookup(tree.left, Math.floor(j / 2)) : lookup(tree.right, Math.floor(j / 2));
}

function size(tree: Braun): number {
  return tree === null ? 0 : 1 + size(tree.left) + size(tree.right);
}

function depth(tree: Braun): number {
  return tree === null ? 0 : 1 + Math.max(depth(tree.left), depth(tree.right));
}

function indices(tree: Braun): number[] {
  return tree === null ? [] : [...indices(tree.left), tree.index, ...indices(tree.right)];
}

test("Lean's lookup finds row i at index i, and nothing past the last row", () => {
  for (const n of [...Array(130).keys(), 255, 256, 257, 1000, 4900, 20_000]) {
    const tree = braun(n);
    assert.equal(size(tree), n);
    for (let i = 0; i < n; i += 1) assert.equal(lookup(tree, i), i, `n = ${n}, i = ${i}`);
    for (const past of [n, n + 1, 2 * n + 1, 2 * n + 2]) assert.equal(lookup(tree, past), undefined, `n = ${n}, past = ${past}`);
  }
});

test("the tree is as shallow as a tree of that size can be", () => {
  for (const n of [1, 2, 3, 4, 7, 8, 100, 4900, 20_000]) assert.equal(depth(braun(n)), Math.floor(Math.log2(n)) + 1, `n = ${n}`);
  assert.equal(braun(0), null);
});

test("the six rows of the library's README sit where its example puts them", () => {
  assert.deepEqual(braun(6), {
    left: { left: { left: null, index: 3, right: null }, index: 1, right: { left: null, index: 5, right: null } },
    index: 0,
    right: { left: { left: null, index: 4, right: null }, index: 2, right: null },
  });
});

test("planted: a layout that puts even indices on the left is not what Lean looks up", () => {
  const mirrored = (n: number, a = 1, b = 0): Braun => (b >= n ? null : { left: mirrored(n, 2 * a, 2 * a + b), index: b, right: mirrored(n, 2 * a, a + b) });
  assert.notEqual(lookup(mirrored(6), 1), 1);
});

test("the subtrees at a depth are the chunks, left before right, and together hold every row below that depth", () => {
  for (const n of [0, 1, 2, 3, 6, 7, 8, 100, 1000]) {
    for (const d of [1, 2, 3, 4]) {
      const chunks = subtreesAt(braun(n), d);
      const above = Math.min(n, 2 ** d - 1);
      assert.equal(chunks.reduce((sum, chunk) => sum + size(chunk), 0), n - above, `n = ${n}, d = ${d}`);
      assert.equal(chunks.length, Math.max(0, Math.min(n - above, 2 ** d)), `n = ${n}, d = ${d}`);
    }
  }
  assert.deepEqual(subtreesAt(braun(6), 1).map(indices), [[3, 1, 5], [4, 2]]);
  assert.deepEqual(subtreesAt(braun(6), 2).map(indices), [[3], [5], [4]]);
  assert.deepEqual(subtreesAt(braun(6), 0).map(indices), [[3, 1, 5, 0, 4, 2]]);
});

test("a certificate is written in chunks above 8,000 transitions, at the depth the library's README names", () => {
  assert.equal(CHUNK_ABOVE, 8000);
  assert.equal(CHUNK_SIZE, 4000);
  assert.equal(needsChunks(4000, 2), false);
  assert.equal(needsChunks(4001, 2), true);
  assert.equal(needsChunks(1, 8001), true);
  // The README's own figures: 1,989 states and six events at depth 2; 4,988 states at depth 3.
  assert.equal(chunkDepth(1989, 6), 2);
  assert.equal(chunkDepth(4988, 6), 3);
  assert.equal(chunkDepth(4900, 2), 2);
  assert.equal(chunkDepth(4001, 2), 2);
  assert.equal(chunkDepth(6, 3), 1);
  assert.equal(chunkDepth(20_000, 6), 5);
  for (const [rows, events] of [[4001, 2], [1989, 6], [20_000, 6], [123_456, 3]] as const) {
    const d = chunkDepth(rows, events);
    assert.equal((rows * events) / 2 ** d <= CHUNK_SIZE, true);
    assert.equal(d === 1 || (rows * events) / 2 ** (d - 1) > CHUNK_SIZE, true);
  }
});

test("planted: a number of rows that is not a whole number from 0 up is refused", () => {
  for (const n of [-1, 1.5, Number.NaN]) assert.throws(() => braun(n), RangeError);
});

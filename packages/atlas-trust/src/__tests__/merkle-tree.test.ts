import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { merkleLeafHash, merkleNodeHash, merkleRoot, merkleProof, verifyProof, merkleInclusion } from '../merkle.js';

function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

function leaves(count: number): string[] {
  return Array.from({ length: count }, (_, i) => sha256Hex(`packet-head-${i}`));
}

describe('merkleRoot', () => {
  it('empty tree produces SHA-256 of empty bytes', () => {
    expect(merkleRoot([])).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('single leaf root is its leaf hash', () => {
    const leaf = 'packet-head-0';
    expect(merkleRoot([leaf])).toBe(merkleLeafHash(leaf));
  });

  it('two-leaf root is the node of both leaf hashes', () => {
    const vals = leaves(2);
    expect(merkleRoot(vals)).toBe(
      merkleNodeHash(merkleLeafHash(vals[0]), merkleLeafHash(vals[1])),
    );
  });

  it('three-leaf tree splits at largest power of two below size', () => {
    const vals = leaves(3);
    expect(merkleRoot(vals)).toBe(
      merkleNodeHash(
        merkleNodeHash(merkleLeafHash(vals[0]), merkleLeafHash(vals[1])),
        merkleLeafHash(vals[2]),
      ),
    );
  });

  it('five-leaf tree splits 4 + 1', () => {
    const vals = leaves(5);
    const firstFour = merkleNodeHash(
      merkleNodeHash(merkleLeafHash(vals[0]), merkleLeafHash(vals[1])),
      merkleNodeHash(merkleLeafHash(vals[2]), merkleLeafHash(vals[3])),
    );
    expect(merkleRoot(vals)).toBe(
      merkleNodeHash(firstFour, merkleLeafHash(vals[4])),
    );
  });

  it('root changes when leaves are reordered', () => {
    const base = leaves(4);
    const swapped = [base[1], base[0], base[2], base[3]];
    expect(merkleRoot(base)).not.toBe(merkleRoot(swapped));
  });

  it('root changes when a leaf is edited', () => {
    const base = leaves(4);
    const edited = [base[0], base[1], base[2], sha256Hex('tampered')];
    expect(merkleRoot(base)).not.toBe(merkleRoot(edited));
  });
});

describe('merkleProof + verifyProof', () => {
  it('every inclusion proof round-trips for trees of 1 to 9 leaves', () => {
    for (let size = 1; size <= 9; size++) {
      const vals = leaves(size);
      const root = merkleRoot(vals);
      for (let index = 0; index < size; index++) {
        const proof = merkleProof(vals, index);
        expect(verifyProof(vals[index], proof, index, size, root)).toBe(true);
      }
    }
  });

  it('wrong index fails verification', () => {
    const vals = leaves(6);
    const root = merkleRoot(vals);
    const proof = merkleProof(vals, 0);
    expect(verifyProof(vals[0], proof, 1, 6, root)).toBe(false);
  });

  it('wrong leaf fails verification', () => {
    const vals = leaves(6);
    const root = merkleRoot(vals);
    const proof = merkleProof(vals, 2);
    expect(verifyProof(vals[3], proof, 2, 6, root)).toBe(false);
  });

  it('tampered sibling hash fails verification', () => {
    const vals = leaves(5);
    const root = merkleRoot(vals);
    const proof = merkleProof(vals, 1);
    proof[0] = 'f'.repeat(64);
    expect(verifyProof(vals[1], proof, 1, 5, root)).toBe(false);
  });

  it('wrong root fails verification', () => {
    const vals = leaves(5);
    const proof = merkleProof(vals, 3);
    expect(verifyProof(vals[3], proof, 3, 5, 'f'.repeat(64))).toBe(false);
  });

  it('extra proof hash is rejected', () => {
    const vals = leaves(5);
    const root = merkleRoot(vals);
    const proof = merkleProof(vals, 2);
    expect(verifyProof(vals[2], [...proof, proof[0]], 2, 5, root)).toBe(false);
  });

  it('missing proof hash is rejected', () => {
    const vals = leaves(5);
    const root = merkleRoot(vals);
    const proof = merkleProof(vals, 2);
    expect(verifyProof(vals[2], proof.slice(0, -1), 2, 5, root)).toBe(false);
  });

  it('single-leaf tree verifies with empty proof', () => {
    const head = sha256Hex('sealed-packet-head');
    const root = merkleLeafHash(head);
    expect(verifyProof(head, [], 0, 1, root)).toBe(true);
  });

  it('negative index returns false', () => {
    expect(verifyProof('x', [], -1, 1, 'y')).toBe(false);
  });

  it('index >= treeSize returns false', () => {
    expect(verifyProof('x', [], 1, 1, 'y')).toBe(false);
  });
});

describe('merkleProof edge cases', () => {
  it('throws on empty log', () => {
    expect(() => merkleProof([], 0)).toThrow('empty log');
  });

  it('throws on out-of-bounds index', () => {
    expect(() => merkleProof(leaves(3), 3)).toThrow();
    expect(() => merkleProof(leaves(3), -1)).toThrow();
  });
});

describe('merkleInclusion', () => {
  it('bundles leaf hash, index, tree size, root, and proof', () => {
    const vals = leaves(5);
    const inc = merkleInclusion(vals, 2);
    expect(inc.leafData).toBe(vals[2]);
    expect(inc.leafHash).toBe(merkleLeafHash(vals[2]));
    expect(inc.index).toBe(2);
    expect(inc.treeSize).toBe(5);
    expect(inc.root).toBe(merkleRoot(vals));
    expect(verifyProof(inc.leafData, inc.proof, inc.index, inc.treeSize, inc.root)).toBe(true);
  });

  it('a stored proof from an older tree stays valid against its own root', () => {
    const vals5 = leaves(5);
    const inc = merkleInclusion(vals5, 1);
    const vals8 = leaves(8);
    expect(verifyProof(inc.leafData, inc.proof, inc.index, inc.treeSize, inc.root)).toBe(true);
    expect(inc.root).not.toBe(merkleRoot(vals8));
  });
});

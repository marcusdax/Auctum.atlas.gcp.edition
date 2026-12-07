/**
 * RFC 6962-style Merkle hashing — canonical v1.
 *
 * Leaf:  SHA-256(0x00 || UTF-8(leafData))
 * Node:  SHA-256(0x01 || rawBytes(leftHash) || rawBytes(rightHash))
 *
 * This matches fieldwright/core/model Engines.kt MerkleHash byte-for-byte.
 * Any platform that computes or verifies a Merkle leaf MUST use these functions.
 */
import { createHash } from 'node:crypto';

const LEAF_PREFIX = 0x00;
const NODE_PREFIX = 0x01;

export function merkleLeafHash(leafData: string): string {
  const prefix = Buffer.from([LEAF_PREFIX]);
  const data = Buffer.from(leafData, 'utf8');
  return createHash('sha256').update(Buffer.concat([prefix, data])).digest('hex');
}

export function merkleNodeHash(leftHash: string, rightHash: string): string {
  const prefix = Buffer.from([NODE_PREFIX]);
  const left = hexToBytes(leftHash);
  const right = hexToBytes(rightHash);
  return createHash('sha256').update(Buffer.concat([prefix, left, right])).digest('hex');
}

export function hexToBytes(hex: string): Buffer {
  if (hex.length % 2 !== 0) throw new Error('Hex string must have even length');
  return Buffer.from(hex, 'hex');
}

export function bytesToHex(bytes: Buffer | Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

export interface MerkleInclusion {
  leafData: string;
  leafHash: string;
  index: number;
  treeSize: number;
  root: string;
  proof: string[];
}

const EMPTY_ROOT = createHash('sha256').update(Buffer.alloc(0)).digest('hex');

function largestPowerOfTwoLessThan(size: number): number {
  let power = 1;
  while (power * 2 < size) power *= 2;
  return power;
}

function treeHash(leaves: string[], from: number, size: number): string {
  if (size === 1) return merkleLeafHash(leaves[from]);
  const split = largestPowerOfTwoLessThan(size);
  const left = treeHash(leaves, from, split);
  const right = treeHash(leaves, from + split, size - split);
  return merkleNodeHash(left, right);
}

export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return EMPTY_ROOT;
  return treeHash(leaves, 0, leaves.length);
}

function collectProof(
  leaves: string[],
  from: number,
  size: number,
  index: number,
  out: string[],
): void {
  if (size <= 1) return;
  const split = largestPowerOfTwoLessThan(size);
  if (index < split) {
    collectProof(leaves, from, split, index, out);
    out.push(treeHash(leaves, from + split, size - split));
  } else {
    collectProof(leaves, from + split, size - split, index - split, out);
    out.push(treeHash(leaves, from, split));
  }
}

export function merkleProof(leaves: string[], index: number): string[] {
  if (leaves.length === 0) throw new Error('Cannot build a proof for an empty log.');
  if (index < 0 || index >= leaves.length) {
    throw new Error(`Leaf index ${index} is outside 0..${leaves.length - 1}.`);
  }
  const path: string[] = [];
  collectProof(leaves, 0, leaves.length, index, path);
  return path;
}

function leafDepth(index: number, size: number): number {
  let ci = index;
  let cs = size;
  let levels = 0;
  while (cs > 1) {
    const split = largestPowerOfTwoLessThan(cs);
    if (ci < split) {
      cs = split;
    } else {
      ci -= split;
      cs -= split;
    }
    levels++;
  }
  return levels;
}

function reconstruct(
  index: number,
  size: number,
  leaf: string,
  siblings: string[],
  cursor: { pos: number },
): string {
  if (size === 1) return merkleLeafHash(leaf);
  const split = largestPowerOfTwoLessThan(size);
  if (index < split) {
    const left = reconstruct(index, split, leaf, siblings, cursor);
    const right = siblings[cursor.pos++];
    return merkleNodeHash(left, right);
  } else {
    const right = reconstruct(index - split, size - split, leaf, siblings, cursor);
    const left = siblings[cursor.pos++];
    return merkleNodeHash(left, right);
  }
}

export function verifyProof(
  leafData: string,
  proof: string[],
  index: number,
  treeSize: number,
  root: string,
): boolean {
  if (index < 0 || treeSize <= 0 || index >= treeSize) return false;
  if (proof.length !== leafDepth(index, treeSize)) return false;
  const cursor = { pos: 0 };
  const candidate = reconstruct(index, treeSize, leafData, proof, cursor);
  return cursor.pos === proof.length && candidate === root;
}

export function merkleInclusion(leaves: string[], index: number): MerkleInclusion {
  if (index < 0 || index >= leaves.length) {
    throw new Error(`Leaf index ${index} is outside the log.`);
  }
  return {
    leafData: leaves[index],
    leafHash: merkleLeafHash(leaves[index]),
    index,
    treeSize: leaves.length,
    root: merkleRoot(leaves),
    proof: merkleProof(leaves, index),
  };
}

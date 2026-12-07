/**
 * Canonical test vectors for the AUCTUM trust layer.
 *
 * Every platform (TypeScript/Atlas, Kotlin/Fieldwright) MUST pass these vectors.
 * If a vector fails, the platform's implementation is wrong — not the vector.
 *
 * Leaf rule:   SHA-256(0x00 || UTF-8(leafData))
 * Node rule:   SHA-256(0x01 || rawBytes(leftHash) || rawBytes(rightHash))
 * Genesis:     '0'.repeat(64)
 *
 * Vectors were computed by the reference implementation and verified against
 * fieldwright/core/model Engines.kt MerkleHash + core/crypto MerkleLog.
 */

export interface MerkleLeafVector {
  input: string;
  expectedLeafHash: string;
}

export interface MerkleNodeVector {
  leftHash: string;
  rightHash: string;
  expectedNodeHash: string;
}

export const MERKLE_TEST_VECTORS = {
  genesis: '0000000000000000000000000000000000000000000000000000000000000000',

  leaves: [
    {
      input: '',
      expectedLeafHash: '6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d',
    },
    {
      input: 'hello',
      expectedLeafHash: '8a2a5c9b768827de5a9552c38a044c66959c68f6d2f21b5260af54d2f87db827',
    },
    {
      input: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
      expectedLeafHash: '0279e2e884140d703c377305d307372e907d1e9c02c341a9896bd8537dcd6631',
    },
  ] satisfies MerkleLeafVector[],

  nodes: [
    {
      leftHash: '8a2a5c9b768827de5a9552c38a044c66959c68f6d2f21b5260af54d2f87db827',
      rightHash: 'aea3cbb336f4d494d8b5a157aedfc480a45a6de7c0968e085433b214f9b41ef7',
      expectedNodeHash: '24233339aadcedf287d262413f03c028eb8db397edd32a2878091151b99bf20f',
    },
  ] satisfies MerkleNodeVector[],

  chain: {
    genesisRecord: {
      preimage: '{"actorId":"op-001","at":"2024-01-15T10:30:00.000Z","kind":"CUSTODY","payload":{"jobId":"job-123"},"prevHash":"0000000000000000000000000000000000000000000000000000000000000000","seq":1,"summary":"Packet opened"}',
      expectedHash: '87f9808c0a3a01a4db5c6f4059ed3b7fede25fe37866a3b37158c574bd4a46c0',
    },
  },
} as const;

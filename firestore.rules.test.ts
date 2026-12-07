import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules Structural & Dirty Dozen Verification Suite.
 * Verifies the hardened Eight-Pillar clauses are present in firestore.rules
 * covering all 12 adversarial payloads defined in security_spec.md.
 */
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

export const dirtyDozenChecks = [
  {
    name: '1. Unauthenticated Write Rejected',
    assert: () => rulesText.includes('function isSignedIn()') && rulesText.includes('request.auth != null'),
  },
  {
    name: '2. Unverified Email Write Rejected',
    assert: () => rulesText.includes('request.auth.token.email_verified == true'),
  },
  {
    name: '3. Identity Spoofing on Create Rejected',
    assert: () =>
      rulesText.includes('data.ownerId == request.auth.uid') &&
      rulesText.includes('data.uid == request.auth.uid'),
  },
  {
    name: '4. Self-Assigned Admin Privilege Rejected',
    assert: () => rulesText.includes("data.role == 'member'") && rulesText.includes('incoming().role == existing().role'),
  },
  {
    name: '5. Shadow / Ghost Field Injection Rejected',
    assert: () => rulesText.includes('data.keys().hasOnly(') && rulesText.includes('affectedKeys().hasOnly('),
  },
  {
    name: '6. Cross-Tenant PII Read Rejected',
    assert: () => rulesText.includes('match /private/{docId}') && rulesText.includes('isOwnerUid(userId)'),
  },
  {
    name: '7. Client Timestamp Forgery Rejected',
    assert: () => rulesText.includes('incoming().createdAt == request.time') && rulesText.includes('incoming().updatedAt == request.time'),
  },
  {
    name: '8. Immutable Owner Mutation Rejected',
    assert: () => rulesText.includes('incoming().ownerId == existing().ownerId') && rulesText.includes('incoming().uid == existing().uid'),
  },
  {
    name: '9. Terminal State Bypass Rejected',
    assert: () => rulesText.includes("existing().status != 'archived'"),
  },
  {
    name: '10. ID Poisoning Rejected',
    assert: () => rulesText.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')") && rulesText.includes('id.size() <= 128'),
  },
  {
    name: '11. Unbounded Array / Payload Exhaustion Rejected',
    assert: () => rulesText.includes('data.activeLayers.size() <= 5') && rulesText.includes('data.title.size() <= 160'),
  },
  {
    name: '12. Blanket List Query Scraping Rejected',
    assert: () => rulesText.includes('allow list: if false;') && rulesText.includes('allow list: if isSignedIn() && existing().ownerId == request.auth.uid;'),
  },
];

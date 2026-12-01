import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const storageRulesPath = path.resolve(process.cwd(), 'storage.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const firebaseClientPath = path.resolve(process.cwd(), 'src/firebase.ts');

const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const storageText = fs.readFileSync(storageRulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));
const firebaseClientText = fs.readFileSync(firebaseClientPath, 'utf-8');

test('firestore.rules enforces global safety net and Eight Pillars primitives without hardcoded emails', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.time/);

  // Must never hardcode personal admin emails in Firestore or Storage rules
  assert.doesNotMatch(rulesText, /gmail\.com|request\.auth\.token\.email\s*==/);
  assert.doesNotMatch(storageText, /gmail\.com|request\.auth\.token\.email\s*==/);
  assert.match(storageText, /request\.auth\.token\.admin == true/);
});

test('Every collection in firebase-blueprint.json has an explicit match block in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 9);
  for (const p of paths) {
    const leafSegment = p.split('/').filter(Boolean)[0];
    assert.ok(
      rulesText.includes(`match /${leafSegment}/`) || rulesText.includes(`match /${leafSegment} `),
      `Missing match block for ${p}`
    );
  }
});

test('Dirty Dozen+ security checks and onboarding invariants are structurally enforced', () => {
  // 1-3: Role escalation blocked; user creation restricted to patient; updates lock role/email/createdAt while allowing requestedRole
  assert.match(rulesText, /incoming\(\)\.role == 'patient'/);
  assert.match(rulesText, /incoming\(\)\.role == existing\(\)\.role/);
  assert.match(rulesText, /incoming\(\)\.email == existing\(\)\.email/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /'requestedRole'/);

  // 4-6: PII isolation & secure list queries (no blanket allow list: if isSignedIn();)
  assert.doesNotMatch(rulesText, /allow list:\s*if\s*isSignedIn\(\);/);

  // 7: Doctor self-verification blocked
  assert.match(rulesText, /incoming\(\)\.status in \['incomplete', 'submitted'\]/);

  // 8-9: Admin registry and auditLogs hardened
  assert.match(rulesText, /match \/admins\/\{adminUid\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rulesText, /match \/auditLogs\/\{logId\}[\s\S]*?allow create: if isValidId\(logId\)\s*&& isAdmin\(\)/);

  // 10-12: Unused prototype operational collections disallow client writes
  for (const col of ['appointments', 'publicQueue', 'conversations', 'messages', 'reviews']) {
    const blockMatch = rulesText.match(new RegExp(`match /${col}/\\{[^}]+\\}[\\s\\S]*?allow create, update, delete: if false;`));
    assert.ok(blockMatch, `Expected client writes disabled on /${col}`);
  }
});

test('src/firebase.ts does not serialize email PII into FirestoreErrorInfo', () => {
  const interfaceBlock = firebaseClientText.match(/export interface FirestoreErrorInfo \{[\s\S]*?\n\}/);
  assert.ok(interfaceBlock, 'FirestoreErrorInfo interface should exist');
  assert.doesNotMatch(interfaceBlock[0], /\bemail\??:/);
});

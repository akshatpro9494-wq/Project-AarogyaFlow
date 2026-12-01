import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

test('firestore.rules enforces global safety net and Eight Pillars primitives', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.time/);
});

test('Every collection in firebase-blueprint.json has an explicit match block in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 8);
  for (const p of paths) {
    const leafSegment = p.split('/').filter(Boolean)[0];
    assert.ok(
      rulesText.includes(`match /${leafSegment}/`) || rulesText.includes(`match /${leafSegment} `),
      `Missing match block for ${p}`
    );
  }
});

test('Dirty Dozen security checks are structurally enforced', () => {
  // 1-3: Role escalation & shadow field injection blocked via hasOnly + role check
  assert.match(rulesText, /incoming\(\)\.role == existing\(\)\.role/);
  assert.match(rulesText, /incoming\(\)\.role in \['patient', 'doctor_applicant', 'hospital_admin_applicant'\]/);

  // 5-6: PII isolation & secure list queries (no blanket allow list: if isSignedIn();)
  assert.doesNotMatch(rulesText, /allow list:\s*if\s*isSignedIn\(\);/);

  // 7: Doctor self-verification blocked
  assert.match(rulesText, /incoming\(\)\.status in \['incomplete', 'submitted'\]/);

  // 10: Master Gate on messages checks parent conversation
  assert.match(rulesText, /get\(\/databases\/\$\(database\)\/documents\/conversations\/\$\(conversationId\)\)\.data\.patientUid/);

  // 11: Reviews verify completed appointment
  assert.match(rulesText, /status == 'completed'/);

  // 12: Terminal appointment states locked
  assert.match(rulesText, /!\(existing\(\)\.status in \['completed', 'cancelled', 'no_show'\]\)/);
});

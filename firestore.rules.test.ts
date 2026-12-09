import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const rules = readFileSync('firestore.rules', 'utf8')
const blueprint = JSON.parse(readFileSync('firebase-blueprint.json', 'utf8'))

test('Firestore rules start with rules_version 2 and default-deny safety net', () => {
  assert.match(rules, /^rules_version = '2';/m)
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/)
})

test('Every collection in firebase-blueprint.json has a matching rule block', () => {
  const paths = Object.keys(blueprint.firestore)
  assert.ok(paths.length >= 14)
  for (const path of paths) {
    const leaf = path.split('/').slice(-2).join('/')
    assert.ok(rules.includes(`match ${path}`) || rules.includes(`match /${leaf}`), `Missing rule block for ${path}`)
  }
})

test('Dirty Dozen security invariants are enforced in firestore.rules', () => {
  // 1 & 5 & 6: No blanket reads/lists on groups or invites
  assert.match(rules, /match \/invites\/\{inviteCode\}[\s\S]*?allow list: if false;/)
  assert.match(rules, /match \/groups\/\{groupId\}[\s\S]*?allow list: if false;/)
  // 2: Strict hasAll + hasOnly validation blueprints
  assert.ok(rules.includes('data.keys().hasAll('))
  assert.ok(rules.includes('data.keys().hasOnly('))
  // 3: Invite-code proof on member join
  assert.ok(rules.includes('getGroup(groupId).data.invite_code == incoming().invite_code'))
  // 4: Creator-only group updates
  assert.ok(rules.includes('isGroupCreator(groupId)'))
  // 7: Deterministic vote IDs bound to request.auth.uid
  assert.ok(rules.includes("voteId == incoming().proposal_id + '_' + request.auth.uid"))
  // 8: Comment deletion restricted to author (or canceled proposal cleanup)
  assert.ok(rules.includes('existing().member_id == request.auth.uid'))
  // 9: Terminal state locking on discussionProposals
  assert.ok(rules.includes("existing().status == 'open'"))
  // 10: Reminder audience isolation on get and list
  assert.ok(rules.includes("existing().audience == 'all'"))
  assert.ok(rules.includes("resource.data.audience == 'all'"))
  // 11: Photo caption maxLength 80 synced with blueprint
  assert.ok(rules.includes('isNullableString(data.caption, 80)'))
  // 12: Server timestamp & authenticated write enforcement (supports Google, Email/Password, and Anonymous guests)
  assert.ok(!rules.includes('request.auth.token.email_verified'))
  assert.ok(rules.includes('function isSignedIn() { return request.auth != null; }'))
  assert.ok(rules.includes('== request.time'))
  // Personal checklist tick protection
  assert.ok(rules.includes('.toSet().difference('))
})

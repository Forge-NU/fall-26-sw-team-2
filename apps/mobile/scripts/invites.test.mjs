import test from 'node:test';
import assert from 'node:assert/strict';

import {
  inviteRowState,
  isTripFull,
  memberAvatars,
  peopleLabel,
  withInvite,
  withoutInvite,
  withoutMember,
} from '../src/lib/invites.ts';

const invite = (id, inviteeId) => ({ id, invitee: { id: inviteeId } });
const member = (id) => ({ id });

test('inviteRowState: you, member, invited, or invite', () => {
  const members = [member('user_me'), member('user_maya')];
  const pending = [invite('i1', 'user_priya')];
  assert.equal(inviteRowState('user_me', 'user_me', members, pending), 'self');
  assert.equal(inviteRowState('user_maya', 'user_me', members, pending), 'member');
  assert.equal(inviteRowState('user_priya', 'user_me', members, pending), 'invited');
  assert.equal(inviteRowState('user_kenji', 'user_me', members, pending), 'invite');
  assert.equal(inviteRowState('user_kenji', 'user_me', [], []), 'invite');
});

test('isTripFull counts members, the owner included, and pending invites', () => {
  assert.equal(isTripFull(1, 0), false);
  assert.equal(isTripFull(9, 0), false);
  assert.equal(isTripFull(8, 1), false);
  assert.equal(isTripFull(9, 1), true);
  assert.equal(isTripFull(10, 0), true);
  assert.equal(isTripFull(1, 9), true);
});

test('withInvite puts the new invite first, once', () => {
  const a = invite('a', 'u1');
  const b = invite('b', 'u2');
  assert.deepEqual(withInvite([a], b), [b, a]);
  assert.deepEqual(withInvite([b, a], b), [b, a]);
  assert.deepEqual(withInvite(undefined, a), [a]);
});

test('withoutInvite and withoutMember drop one entry', () => {
  assert.deepEqual(withoutInvite([invite('a', 'u1'), invite('b', 'u2')], 'a'), [invite('b', 'u2')]);
  assert.deepEqual(withoutInvite(undefined, 'a'), []);
  assert.deepEqual(withoutMember([member('u1'), member('u2')], 'u1'), [member('u2')]);
  assert.deepEqual(withoutMember(undefined, 'u1'), []);
});

test('memberAvatars shows the first five and counts the rest', () => {
  const ten = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(memberAvatars(ten), { shown: [0, 1, 2, 3, 4], more: 5 });
  assert.deepEqual(memberAvatars([0, 1]), { shown: [0, 1], more: 0 });
  assert.deepEqual(memberAvatars(ten, 3).more, 7);
});

test('peopleLabel', () => {
  assert.equal(peopleLabel(1), '1 person');
  assert.equal(peopleLabel(4), '4 people');
});

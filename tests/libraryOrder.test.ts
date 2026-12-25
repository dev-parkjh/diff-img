import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryRows, reorderLibrary } from '../src/libraryOrder.ts';

const photos = (ids: string) => Array.from(ids, id => ({ id }));
const groups = [photos('abc'), photos('x'), photos('de'), photos('fg')];

test('그룹을 처음, 중간, 끝으로 옮겨도 각 그룹의 사진 순서를 유지한다', () => {
  const rows = libraryRows(groups, [...'cbadefg']);
  assert.deepEqual(reorderLibrary(rows, { from: 'f', to: 'a' }), [...'fgcbade']);
  assert.deepEqual(reorderLibrary(rows, { from: 'a', to: 'd' }), [...'decbafg']);
  assert.deepEqual(reorderLibrary(rows, { from: 'a', to: 'f' }), [...'defgcba']);
  assert.deepEqual(rows[0].members, photos('cba'));
});

test('맨 앞 사진을 옮겨도 원래 그룹 참조와 그룹 ID로 계속 정렬할 수 있다', () => {
  const initial = libraryRows(groups, []);
  const order = reorderLibrary(initial, { groupId: 'a', from: 'a', to: 'c' });
  assert.deepEqual(order, [...'bcadefg']);
  const rows = libraryRows(groups, order!);
  assert.equal(rows[0].group, groups[0]);
  assert.deepEqual(rows[0].members, photos('bca'));
  assert.deepEqual(reorderLibrary(rows, { groupId: 'a', from: 'a', to: 'b' }), [...'abcdefg']);
  assert.deepEqual(initial[0].members, photos('abc'));
});

test('그룹 경계를 넘거나 개별 사진, 없는 항목, 같은 위치로 이동하면 무시한다', () => {
  const rows = libraryRows(groups, []);
  for (const move of [
    { groupId: 'a', from: 'a', to: 'd' }, { groupId: 'a', from: 'd', to: 'a' },
    { from: 'x', to: 'a' }, { from: 'a', to: 'x' }, { groupId: 'x', from: 'x', to: 'a' },
    { groupId: 'missing', from: 'a', to: 'd' }, { from: 'missing', to: 'd' },
    { from: 'a', to: 'a' }, { groupId: 'a', from: 'b', to: 'b' },
  ]) assert.equal(reorderLibrary(rows, move), undefined);
});

test('첫 사진 삭제와 재분류 후에도 남은 사진 순서를 따르고 새 사진을 뒤에 붙인다', () => {
  const order = [...'decabfg'];
  const updated = [photos('bhc'), photos('ie'), photos('jfga'), photos('kl')];
  const original = structuredClone(updated);
  const rows = libraryRows(updated, order);
  assert.deepEqual(rows.map(row => row.members), ['ei', 'cbh', 'afgj', 'kl'].map(photos));
  assert.equal(rows[0].group, updated[1]);
  assert.deepEqual(updated, original);
  assert.deepEqual(order, [...'decabfg']);
  assert.deepEqual(libraryRows([], order), []);
});

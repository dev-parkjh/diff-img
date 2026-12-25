import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPair, photoGroupName, resolveSelection, selectPhoto } from '../src/selection.ts';

const original = { id: '1', name: 'IMG_1234.jpg' };
const edit = { id: '2', name: 'IMG_1234_보정본.jpg' };
const third = { id: '3', name: 'IMG_1234_최종본.jpg' };
const solo = { id: '4', name: '다른 장면.jpg' };

test('세 장 중 전이나 후만 바꾸면 다른 쪽은 그대로 유지한다', () => {
  const group = [original, edit, third];
  const pair = defaultPair(group);
  const first = selectPhoto(group, pair, 'before', edit.id);
  assert.deepEqual(first, { beforeId: edit.id, afterId: third.id });
  const second = selectPhoto(group, first, 'after', original.id);
  assert.deepEqual(second, { beforeId: edit.id, afterId: original.id });
  assert.deepEqual(selectPhoto(group, second, 'after', original.id), second);
  assert.deepEqual(resolveSelection([group], second), { group, before: edit, after: original });
});

test('이미 반대편에 있는 사진을 선택하면 양방향으로 맞바꾸고 한 장만 있을 때는 중복하지 않는다', () => {
  const group = [original, edit, third];
  const pair = { beforeId: edit.id, afterId: third.id };
  const swapped = { beforeId: third.id, afterId: edit.id };
  assert.deepEqual(selectPhoto(group, pair, 'before', third.id), swapped);
  assert.deepEqual(selectPhoto(group, pair, 'after', edit.id), swapped);
  const single = defaultPair([solo]);
  assert.deepEqual(selectPhoto([solo], single, 'after', solo.id), single);
  assert.deepEqual(selectPhoto([solo], single, 'after', edit.id), single);
});

test('현재 그룹 밖의 사진은 어느 쪽에도 지정할 수 없다', () => {
  const group = [original, edit, third];
  const pair = { beforeId: edit.id, afterId: original.id };
  assert.deepEqual(selectPhoto(group, pair, 'before', solo.id), pair);
  assert.deepEqual(selectPhoto(group, pair, 'after', solo.id), pair);
});

test('다른 그룹의 전후 버튼은 그 그룹의 기본 조합 또는 저장된 조합을 기준으로 동작한다', () => {
  const group = [original, edit, third];
  const previous = { beforeId: 'other-1', afterId: 'other-2' };
  assert.deepEqual(selectPhoto(group, previous, 'after', edit.id), { beforeId: original.id, afterId: edit.id });
  assert.deepEqual(selectPhoto(group, previous, 'before', edit.id), { beforeId: edit.id, afterId: third.id });
  const saved = { beforeId: third.id, afterId: original.id };
  assert.deepEqual(selectPhoto(group, saved, 'after', edit.id), { beforeId: third.id, afterId: edit.id });
  assert.deepEqual(selectPhoto(group, saved, 'before', edit.id), { beforeId: edit.id, afterId: original.id });
});

const groupName = (...names: string[]) => photoGroupName(names.map(name => ({ name })));

test('그룹 이름에 원본 파일명 또는 보정본들의 공통 이름을 사용한다', () => {
  assert.equal(groupName('1222_수정.png', '1222.jpg'), '1222');
  assert.equal(groupName('IMG_1234-보정-2.jpg', 'IMG_1234_최종본.png'), 'IMG_1234');
  assert.equal(groupName('앨범_수정 전.jpg'.normalize('NFD'), '앨범_수정후.png'), '앨범');
  assert.equal(groupName('IMG_E0070.JPG', 'IMG_0070.HEIC'), 'IMG_0070');
  assert.equal(groupName('Portrait_검수.png', 'Portrait.jpg'), 'Portrait');
  assert.equal(groupName('Portrait.jpg', 'portrait.png'), 'Portrait');
  assert.equal(groupName('QWE_1484수정.jpg', 'QWE_1484수정본.png'), 'QWE_1484');
  assert.equal(groupName('IMG_1234.jpg', 'IMG_1235-보정.png'), undefined);
  assert.equal(groupName('1222.jpg', '1222_수정.png', '12220.jpg'), undefined);
  assert.equal(groupName('원본.jpg', '보정본.jpg'), undefined);
});

test('구분자 없이 문자를 덧붙인 사진은 원래 파일명을 그룹 이름으로 사용한다', () => {
  assert.equal(groupName('QWE_1484.jpg', 'QWE_1484우.jpg'), 'QWE_1484');
  assert.equal(groupName('QWE_1484우.jpg'.normalize('NFD'), 'qwe_1484Left.png', 'QWE_1484.jpg'), 'QWE_1484');
  assert.equal(groupName('인물사진검수본.jpg', '인물사진.jpg'), '인물사진');
  assert.equal(groupName('Portrait.jpg', 'portraitCopy.png', 'Portrait_검수.jpg'), 'Portrait');
  assert.equal(groupName('QWE_1484좌.jpg', 'QWE_1484우.jpg'), 'QWE_1484');
  assert.equal(groupName('QWE_1484좌-보정.png', 'QWE_1484우.jpg'), 'QWE_1484');
  assert.equal(groupName('QWE_1484.jpg', 'QWE_14840우.jpg'), undefined);
  assert.equal(groupName('QWE_1484좌.jpg', 'QWE_1485우.jpg'), undefined);
  assert.equal(groupName('QWE_1484좌.jpg', 'QWE_1484우.jpg', 'QWE_14840.jpg'), undefined);
});

test('유사 그룹을 우선 열고 파일명에 표시된 전후 순서를 사용한다', () => {
  assert.deepEqual(defaultPair([edit, original]), { beforeId: '1', afterId: '2' });
  const pair = resolveSelection([[solo], [edit, original]], {});
  assert.equal(pair.before, original);
  assert.equal(pair.after, edit);
});

test('재분류로 전후가 갈라지면 전 사진의 그룹에서만 후 사진을 다시 찾는다', () => {
  const left = [original, edit];
  const right = [solo, third];
  const split = { beforeId: edit.id, afterId: third.id };
  assert.deepEqual(resolveSelection([right, left], split), { group: left, before: edit, after: original });
  assert.deepEqual(defaultPair(right, split), { beforeId: solo.id, afterId: third.id });
  const single = [edit];
  assert.deepEqual(resolveSelection([right, single], split), { group: single, before: edit, after: undefined });
});

test('선택한 사진 삭제 시 생존 멤버를 우선하고 마지막 한 장도 열 수 있다', () => {
  const picked = { beforeId: original.id, afterId: edit.id };
  assert.equal(resolveSelection([[edit, third]], picked).before, third);
  assert.equal(resolveSelection([[edit, third]], picked).after, edit);
  assert.equal(resolveSelection([[solo], [edit]], picked).before, edit);
  assert.equal(resolveSelection([[solo], [edit]], picked).after, undefined);
  assert.equal(resolveSelection([], picked).before, undefined);
});

test('단독 사진에 유사한 사진이 추가되면 해당 그룹의 비교 쌍을 만든다', () => {
  const pair = resolveSelection([[original, edit], [solo]], { beforeId: original.id });
  assert.equal(pair.before, original);
  assert.equal(pair.after, edit);
});

test('명시한 전후는 일반 편집 단어, 파일 시각, 가져온 순서보다 우선한다', () => {
  for (const [beforeName, afterName] of [
    ['피부_수정본_수정 전.jpg', '피부_수정본_수정후.jpg'],
    ['Portrait-Before-Edit.JPG', 'Portrait-After-Edit.JPG'],
    ['사진_전.jpg', '사진_후.jpg'],
    ['비포.jpg', '애프터.jpg'],
    ['비포사진.jpg', '에프터사진.jpg'],
    ['인물_무보정.jpg', '인물_원본_편집본.jpg'],
  ]) {
    const before = { id: 'b', name: beforeName.normalize('NFD'), lastModified: 500 };
    const after = { id: 'a', name: afterName, lastModified: 100 };
    for (const photos of [[before, after], [after, before]]) {
      assert.deepEqual(defaultPair(photos), { beforeId: before.id, afterId: after.id });
    }
  }
});

test('로이 리터치의 보정 접미사와 번호에서 같은 원본의 최신 보정본을 찾는다', () => {
  const photo = (id: string, name: string) => ({ id, name, lastModified: 100 });
  const source = photo('b', 'IMG_0130_수정전.jpg');
  const first = photo('e1', 'IMG_0130_수정전-보정.png');
  const second = photo('e2', 'IMG_0130_수정전-보정-2.jpg');
  const tenth = photo('e10', 'IMG_0130_수정전-보정-10.jpg');
  const burst = photo('burst', 'IMG_0129.jpg');
  for (const files of [[tenth, burst, second, source, first], [source, first, second, burst, tenth]]) {
    assert.deepEqual(defaultPair(files), { beforeId: 'b', afterId: 'e10' });
  }
});

test('무관한 연사 프레임보다 원본과 파일명이 대응하는 아이폰 편집본 또는 버전을 우선한다', () => {
  const unpaired = { id: 'other', name: 'IMG_0001.jpg' };
  assert.deepEqual(defaultPair([unpaired, { id: 'e', name: 'IMG_E0070.JPG' }, { id: 'b', name: 'IMG_0070.HEIC' }]),
    { beforeId: 'b', afterId: 'e' });
  assert.deepEqual(defaultPair([unpaired, { id: '2', name: 'image_v2.jpg' }, { id: '1', name: 'image_v1.jpg' }]),
    { beforeId: '1', afterId: '2' });
});

test('이름이 같으면 명확히 표시된 상위 폴더를 사용하고, 파일에 직접 쓴 방향을 우선한다', () => {
  const before = { id: 'b', name: 'IMG_0001.jpg', relativePath: '앨범/01_수정 전/하위/IMG_0001.jpg', lastModified: 200 };
  const after = { id: 'a', name: 'IMG_0001.jpg', relativePath: '앨범/02_수정본/IMG_0001.jpg', lastModified: 100 };
  assert.deepEqual(defaultPair([after, before]), { beforeId: 'b', afterId: 'a' });
  for (const name of ['IMG_0001_최종본.jpg', 'IMG_0001_원본.jpg']) {
    assert.deepEqual(defaultPair([{ ...after, name }, { ...before, name }]), { beforeId: 'b', afterId: 'a' });
  }
  assert.deepEqual(defaultPair([{ ...after, name: '사진_before.jpg' }, { ...before, name: '사진_after.jpg' }]),
    { beforeId: 'a', afterId: 'b' });
  // A collection name with both roles is not evidence that a photo was edited.
  assert.deepEqual(defaultPair([
    { id: 'a', name: 'A.jpg', relativePath: 'Before-After/A.jpg', lastModified: 100 },
    { id: 'b', name: 'B.jpg', relativePath: '기타/B.jpg', lastModified: 200 },
  ]), { beforeId: 'a', afterId: 'b' });
});

test('단서가 없는 사진은 수정 시각, 시각이 없거나 같으면 자연스러운 숫자 순서로 비교한다', () => {
  const oldest = { id: 'b', name: 'Z.jpg', lastModified: 10 };
  const newest = { id: 'a', name: 'A.jpg', lastModified: 30 };
  const middle = { id: 'm', name: 'B.jpg', lastModified: 20 };
  assert.deepEqual(defaultPair([middle, newest, oldest]), { beforeId: 'b', afterId: 'a' });
  assert.deepEqual(defaultPair([{ ...newest, name: '선비포럼.jpg' }, { ...oldest, name: '애프터눈.jpg' }]),
    { beforeId: 'b', afterId: 'a' });
  for (const lastModified of [undefined, 100]) {
    assert.deepEqual(defaultPair([{ id: '10', name: '사진10.jpg', lastModified }, { id: '2', name: '사진2.jpg', lastModified }]),
      { beforeId: '2', afterId: '10' });
  }
});

test('자동 비교는 그룹을 유지하면서 나중에 들어온 원본과 최종본을 반영하고 수동 순서는 보존한다', () => {
  const anchor = { beforeId: edit.id, afterId: third.id };
  const groups = [[solo], [third, edit, original]];
  assert.equal(resolveSelection(groups, anchor, true).before, original);
  assert.equal(resolveSelection(groups, anchor, true).after, third);
  assert.equal(resolveSelection(groups, anchor).before, edit);
  const automatic = resolveSelection([[solo], [edit, original]], { beforeId: edit.id }, true);
  assert.equal(automatic.before, original);
  assert.equal(automatic.after, edit);
});

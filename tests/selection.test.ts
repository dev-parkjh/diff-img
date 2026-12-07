import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPair, resolveSelection } from '../src/selection.ts';

const original = { id: '1', name: 'IMG_1234.jpg' };
const edit = { id: '2', name: 'IMG_1234_보정본.jpg' };
const third = { id: '3', name: 'IMG_1234_최종본.jpg' };
const solo = { id: '4', name: '다른 장면.jpg' };

test('유사 그룹을 우선 열고 파일명에 표시된 전후 순서를 사용한다', () => {
  assert.deepEqual(defaultPair([edit, original]), { beforeId: '1', afterId: '2' });
  const pair = resolveSelection([[solo], [edit, original]], {});
  assert.equal(pair.before, original);
  assert.equal(pair.after, edit);
});

test('직접 고른 서로 다른 그룹의 사진과 전후 순서를 유지한다', () => {
  const pair = resolveSelection([[original, edit], [solo]], { beforeId: solo.id, afterId: original.id });
  assert.equal(pair.before, solo);
  assert.equal(pair.after, original);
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

import assert from 'node:assert/strict';
import test from 'node:test';
import { folderPhotoFiles, pickLocalFolder, readPhotoDrop, supportsLocalFolderPicker } from '../src/folderImport.ts';
import { photoPath } from '../src/photoPath.ts';

function fileEntry(file: File): FileSystemEntry {
  return { name: file.name, isFile: true, isDirectory: false, file: (done: FileCallback) => done(file) } as FileSystemFileEntry;
}

function directory(name: string, ...batches: (FileSystemEntry[] | Error)[]): FileSystemEntry {
  return {
    name, isFile: false, isDirectory: true,
    createReader() {
      let index = 0;
      return { readEntries(done: FileSystemEntriesCallback, fail: (error: Error) => void) {
        const batch = batches[index++] ?? [];
        if (batch instanceof Error) fail(batch);
        else done(batch);
      } };
    },
  } as FileSystemDirectoryEntry;
}

function localDirectory(name: string, ...children: unknown[]) {
  return { kind: 'directory', name, async *values() {
    for (const child of children) {
      if (child instanceof Error) throw child;
      yield child;
    }
  } };
}

test('local folder open requests read access on click and preserves usable nested photos and paths', async t => {
  const original = new File(['original'], 'IMG.jpg');
  const edited = new File(['edited'], 'IMG.jpg');
  const asHandle = (file: File) => ({ kind: 'file', name: file.name, getFile: async () => file });
  const denied = new DOMException('denied', 'NotAllowedError');
  const root = localDirectory('앨범',
    localDirectory('원본', asHandle(original)),
    localDirectory('broken', denied),
    { kind: 'file', name: 'gone.jpg', getFile: async () => { throw denied; } },
    localDirectory('__MACOSX', asHandle(edited)),
    localDirectory('보정본', asHandle(edited)),
    asHandle(new File([], 'notes.txt')), asHandle(new File([], '._IMG.jpg')));
  const events: string[] = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    async showDirectoryPicker(options: unknown) {
      assert.deepEqual(options, { mode: 'read' });
      events.push('open');
      return root;
    },
  } });
  t.after(() => previous ? Object.defineProperty(globalThis, 'window', previous) : Reflect.deleteProperty(globalThis, 'window'));
  assert.ok(supportsLocalFolderPicker());
  const reading = pickLocalFolder(() => events.push('read'));
  assert.deepEqual(events, ['open']);
  assert.deepEqual(await reading, { files: [original, edited], unreadable: 2 });
  assert.deepEqual(events, ['open', 'read']);
  assert.equal(photoPath(original), '앨범/원본/IMG.jpg');
  assert.equal(photoPath(edited), '앨범/보정본/IMG.jpg');
});

test('cancel is silent and blocked folder access reaches the caller', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  t.after(() => previous ? Object.defineProperty(globalThis, 'window', previous) : Reflect.deleteProperty(globalThis, 'window'));
  assert.equal(supportsLocalFolderPicker(), false);
  await assert.rejects(pickLocalFolder(), { name: 'NotSupportedError' });
  for (const name of ['AbortError', 'SecurityError', 'NotAllowedError']) {
    window.showDirectoryPicker = async () => { throw new DOMException('picker closed', name); };
    const result = pickLocalFolder(() => assert.fail('reading must only start after a selection'));
    if (name === 'AbortError') assert.equal(await result, null);
    else await assert.rejects(result, { name });
  }
});

test('folder picker preserves nested photos, including MIME-less filenames, and skips metadata', () => {
  const withPath = (relative: string, type: string) => {
    const file = new File([], relative.split('/').pop()!, { type });
    Object.defineProperty(file, 'webkitRelativePath', { value: relative });
    return file;
  };
  const original = withPath('album/original/sub/IMG.JPG', '');
  const edited = withPath('album/edited/IMG', 'image/webp');
  assert.deepEqual(folderPhotoFiles([
    original, edited, withPath('album/__MACOSX/IMG.JPG', 'image/jpeg'),
    withPath('album/._IMG.JPG', ''), withPath('album/.DS_Store', ''), withPath('album/sub/notes.txt', 'text/plain'),
  ]), [original, edited]);
  assert.equal(photoPath(original), 'album/original/sub/IMG.JPG');
  assert.equal(photoPath(edited), 'album/edited/IMG');
  assert.equal(photoPath(withPath('/Users/me/original/IMG.JPG', 'image/jpeg')), undefined);
});

test('directory drop drains batches at every depth and retains siblings on read errors', async () => {
  const files = Array.from({ length: 101 }, (_, index) => new File([], `IMG-${index}.jpg`));
  const edited = new File([], 'edited.png');
  const direct = new File([], 'loose.gif');
  const brokenFile = {
    isFile: true, isDirectory: false, file: (_done: FileCallback, fail: ErrorCallback) => fail(new DOMException('denied')),
  } as FileSystemFileEntry;
  const nested = directory('archive',
    files.slice(0, 100).map(fileEntry),
    [fileEntry(files[100]), directory('inner', [brokenFile, directory('retouch', [fileEntry(edited)])])],
    [directory('inaccessible', new Error('denied')), directory('__MACOSX', [fileEntry(edited)])]);
  let dropEventActive = true;
  const transfer = { files: [], items: [
    { kind: 'file', webkitGetAsEntry: () => nested },
    { kind: 'string' },
    { kind: 'file', getAsFile: () => dropEventActive ? direct : null },
  ] } as unknown as DataTransfer;
  const result = readPhotoDrop(transfer);
  dropEventActive = false;
  assert.deepEqual(await result, { files: [...files, edited, direct], unreadable: 2 });
  assert.equal(photoPath(edited), 'archive/inner/retouch/edited.png');
  assert.equal(photoPath(direct), undefined);
});

test('a plain-file drop also works with only DataTransfer.files, and empty directories yield no photos', async () => {
  const photo = new File([], 'single.WEBP');
  const transfer = { files: [photo], items: [] } as unknown as DataTransfer;
  assert.deepEqual(await readPhotoDrop(transfer), { files: [photo], unreadable: 0 });
  const empty = { files: [], items: [{ kind: 'file', webkitGetAsEntry: () => directory('empty') }] } as unknown as DataTransfer;
  assert.deepEqual(await readPhotoDrop(empty), { files: [], unreadable: 0 });
});

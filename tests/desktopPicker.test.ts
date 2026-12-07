import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { promises as fs, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import pickerModule from '../desktop/photo-picker.cjs';
import { pickDesktopPhotos } from '../src/desktopPicker.ts';
import { photoPath } from '../src/photoPath.ts';

test('macOS picker imports a mixed selection in one dialog, skips missing files and releases its selection', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'photo-picker-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const nested = path.join(dir, 'album', 'nested');
  await fs.mkdir(nested, { recursive: true });
  const first = path.join(dir, 'first.JPG');
  const second = path.join(nested, 'second.webp');
  const removed = path.join(nested, 'removed.png');
  await Promise.all([first, second, removed, path.join(nested, 'notes.txt'), path.join(nested, '._second.webp')]
    .map(file => fs.writeFile(file, path.basename(file))));
  await fs.symlink(dir, path.join(nested, 'cycle'));

  const page = path.join(dir, 'index.html');
  const frame = { url: pathToFileURL(page).href + '?titlebar=mac' };
  const handlers = new Map();
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: frame, ipc: { handle: (name: string, handler: unknown) => handlers.set(name, handler) },
  });
  let result = { canceled: false, filePaths: [first, path.join(dir, 'album'), second, path.join(dir, 'missing')] };
  pickerModule.installPhotoPicker({ webContents: contents }, {
    async showOpenDialog(_win: unknown, options: { properties: string[] }) {
      assert.deepEqual(options.properties, ['openFile', 'openDirectory', 'multiSelections']);
      return result;
    },
  }, page);
  const invoke = (name: string, ...args: unknown[]) => handlers.get('photos:' + name)({ senderFrame: frame }, ...args);
  let id = 0;
  const picker = {
    async open() {
      const selection = await invoke('pick');
      if (selection) id = selection.id;
      return selection;
    },
    read: (token: number, index: number) => invoke('read', token, index),
    release: (token: number) => invoke('release', token),
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { photoPicker: picker } });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  let lastRead = 0;
  const selected = await pickDesktopPhotos((read, total) => {
    assert.equal(total, 3);
    lastRead = read;
    if (!read) unlinkSync(removed);
  });
  assert.ok(selected);
  assert.equal(selected.unreadable, 2);
  assert.equal(lastRead, 3);
  assert.deepEqual(selected.files.map(file => [file.name, file.type]), [['first.JPG', 'image/jpeg'], ['second.webp', 'image/webp']]);
  assert.equal(await selected.files[0].text(), 'first.JPG');
  assert.deepEqual(selected.files.map(photoPath), [undefined, 'album/nested/second.webp']);
  await assert.rejects(picker.read(id, 0));
  await assert.rejects(handlers.get('photos:pick')({ senderFrame: { url: frame.url } }));

  result = { canceled: false, filePaths: [second, nested, path.join(dir, 'album')] };
  const overlap = await pickDesktopPhotos();
  assert.deepEqual(overlap?.files.map(photoPath), ['album/nested/second.webp']);

  result = { canceled: true, filePaths: [] };
  assert.equal(await pickDesktopPhotos(), null);
  result = { canceled: false, filePaths: [path.join(nested, 'notes.txt')] };
  assert.deepEqual(await pickDesktopPhotos(), { files: [], unreadable: 0 });
});

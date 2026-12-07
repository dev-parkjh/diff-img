const { constants, promises: fs } = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const formats = new Map(Object.entries({
  avif: 'avif', bmp: 'bmp', gif: 'gif', heic: 'heic', heif: 'heif', ico: 'x-icon',
  jfif: 'jpeg', jpeg: 'jpeg', jpg: 'jpeg', jxl: 'jxl', png: 'png', svg: 'svg+xml',
  tif: 'tiff', tiff: 'tiff', webp: 'webp',
}));

function photoType(filename) {
  return formats.get(path.extname(filename).slice(1).toLowerCase());
}

async function collectPhotoPaths(roots) {
  const files = [];
  const seen = new Set();
  const selectedFolders = [];
  let unreadable = 0;

  async function visit(filename, entry) {
    if (seen.has(filename)) return;
    seen.add(filename);
    const name = path.basename(filename);
    if (name.startsWith('._') || name === '__MACOSX') return;
    if (entry.isFile()) {
      if (photoType(filename)) files.push(filename);
      return;
    }
    if (!entry.isDirectory()) return;
    let children;
    try {
      children = await fs.readdir(filename, { withFileTypes: true });
    } catch {
      unreadable++;
      return;
    }
    for (const child of children) await visit(path.join(filename, child.name), child);
  }

  for (const root of roots) {
    try {
      const filename = await fs.realpath(root);
      const entry = await fs.stat(filename);
      if (entry.isDirectory()) selectedFolders.push(filename);
      await visit(filename, entry);
    } catch {
      unreadable++;
    }
  }
  // With overlapping selections, use the outermost selected folder even when a child was picked first.
  selectedFolders.sort((a, b) => a.length - b.length);
  return {
    files: files.map(filename => {
      const folder = selectedFolders.find(directory => filename.startsWith(path.join(directory, path.sep)));
      return { filename, relativePath: folder && path.relative(path.dirname(folder), filename) };
    }),
    unreadable,
  };
}

function installPhotoPicker(window, dialog, page) {
  const contents = window.webContents;
  let current;
  let nextId = 0;

  function checkFrame(event) {
    const frame = event.senderFrame;
    if (!frame || frame !== contents.mainFrame || !frame.url.startsWith('file:') ||
        fileURLToPath(frame.url).normalize('NFC') !== page.normalize('NFC')) {
      throw new Error('사진 비교 창에서만 파일을 열 수 있습니다.');
    }
  }

  contents.ipc.handle('photos:pick', async event => {
    checkFrame(event);
    if (current) throw new Error('이미 사진을 가져오고 있습니다.');
    const selection = { id: ++nextId, files: [] };
    current = selection;
    try {
      const result = await dialog.showOpenDialog(window, {
        title: '사진 또는 폴더 선택', buttonLabel: '가져오기',
        properties: ['openFile', 'openDirectory', 'multiSelections'],
        filters: [{ name: '사진', extensions: [...formats.keys()] }],
      });
      if (result.canceled || current !== selection) return null;
      const { files, unreadable } = await collectPhotoPaths(result.filePaths);
      if (current !== selection) return null;
      selection.files = files;
      return { id: selection.id, count: files.length, unreadable };
    } finally {
      if (!selection.files.length && current === selection) current = undefined;
    }
  });

  contents.ipc.handle('photos:read', async (event, id, index) => {
    checkFrame(event);
    if (!current || current.id !== id || !Number.isSafeInteger(index) || index < 0 || index >= current.files.length) {
      throw new Error('선택한 사진을 찾을 수 없습니다.');
    }
    const { filename, relativePath } = current.files[index];
    let handle;
    try {
      handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const stat = await handle.stat();
      if (!stat.isFile()) return null;
      const bytes = await handle.readFile();
      const buffer = bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return { name: path.basename(filename), relativePath, type: 'image/' + photoType(filename),
        lastModified: stat.mtimeMs, bytes: buffer };
    } catch {
      return null;
    } finally {
      await handle?.close();
    }
  });

  contents.ipc.handle('photos:release', (event, id) => {
    checkFrame(event);
    if (current?.id === id) current = undefined;
  });
  contents.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) current = undefined;
  });
  contents.on('render-process-gone', () => { current = undefined; });
}

module.exports = { installPhotoPicker };

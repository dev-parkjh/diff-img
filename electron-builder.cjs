const { execFileSync } = require('node:child_process');
const { mkdirSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { productName } = require('./package.json');

const icon = 'release/.packaging/icon.icns';

function prepareMacIcon() {
  const iconset = path.join(path.dirname(icon), 'icon.iconset');
  mkdirSync(iconset, { recursive: true });
  for (const points of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = String(points * scale);
      const suffix = scale === 1 ? '' : '@2x';
      const filename = path.join(iconset, `icon_${points}x${points}${suffix}.png`);
      execFileSync('/usr/bin/sips', [
        '-s', 'format', 'png', '-z', pixels, pixels, 'public/icon.svg', '--out', filename,
      ]);
    }
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', icon]);
}

function checkMacHelperNames({ appOutDir, packager, electronPlatformName }) {
  if (electronPlatformName !== 'darwin') return;
  const contents = path.join(appOutDir, packager.appInfo.productFilename + '.app', 'Contents');
  const name = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleName', 'raw', '-n', '-o', '-', path.join(contents, 'Info.plist')], { encoding: 'utf8' });
  // A filesystem existence check would also accept the other Unicode normalization.
  const bundles = readdirSync(path.join(contents, 'Frameworks'));
  for (const suffix of [' Helper', ' Helper (GPU)', ' Helper (Renderer)', ' Helper (Plugin)']) {
    const helper = name + suffix;
    if (!bundles.includes(helper + '.app') ||
        !readdirSync(path.join(contents, 'Frameworks', helper + '.app', 'Contents', 'MacOS')).includes(helper)) {
      throw new Error('앱 내부 이름과 보조 실행파일 이름의 바이트가 일치하지 않습니다: ' + helper);
    }
  }
}

module.exports = {
  appId: 'app.roiphoto.compare',
  productName,
  directories: { output: 'release' },
  electronDist: 'node_modules/electron/dist',
  npmRebuild: false,
  files: ['desktop/*.cjs', 'dist/**'],
  extraResources: [
    ...['react', 'react-dom', 'scheduler', 'lucide-react', 'electron'].map(name => ({
      from: `node_modules/${name}/LICENSE`,
      to: `licenses/${name}.txt`,
    })),
    { from: 'node_modules/electron/dist/LICENSES.chromium.html', to: 'licenses/Chromium.html' },
  ],
  mac: {
    // Electron compares helper paths byte-for-byte. electron-builder emits NFD filenames on macOS.
    extendInfo: { CFBundleName: productName.normalize('NFD') },
    category: 'public.app-category.photography',
    icon,
    minimumSystemVersion: '13.0',
    identity: '-',
    timestamp: 'none',
    // Chromium locale/data packs are sealed as resources by their enclosing bundle.
    signIgnore: ['\\.pak$'],
    notarize: false,
    forceCodeSigning: true,
  },
  beforePack: prepareMacIcon,
  afterPack: checkMacHelperNames,
};

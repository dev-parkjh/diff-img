// Dropped directory entries and reconstructed Files do not carry webkitRelativePath.
const importedPaths = new WeakMap<File, string>();

export function withPhotoPath(file: File, relativePath?: string): File {
  if (relativePath) importedPaths.set(file, relativePath);
  return file;
}

export function photoPath(file: File): string | undefined {
  const path = importedPaths.get(file) || file.webkitRelativePath;
  if (!path || /^[A-Za-z]:[\\/]|^\\/.test(path)) return undefined;
  const parts = path.split('/');
  if (parts.length < 2 || parts.some(part => !part || part === '.' || part === '..')) return undefined;
  return path;
}

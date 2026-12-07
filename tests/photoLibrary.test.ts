import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import test from "node:test";
import { PhotoLibrary, type LibraryPhoto } from "../src/photoLibrary.ts";
import { withPhotoPath } from "../src/photoPath.ts";

function makePhoto(file: File, id: string): LibraryPhoto {
  return {
    id, name: file.name, width: 100, height: 100,
    url: URL.createObjectURL(file),
    thumbnailUrl: URL.createObjectURL(new Blob(["thumb"])),
    features: {} as LibraryPhoto["features"],
  };
}

test("each new library starts empty and importing never accesses IndexedDB", async t => {
  let databaseAccesses = 0;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    get() {
      databaseAccesses++;
      throw new Error("Unexpected persistent storage access");
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else Reflect.deleteProperty(globalThis, "indexedDB");
  });

  const decode = async (file: File, id: string) => makePhoto(file, id);
  const first = new PhotoLibrary(decode);
  const file = new File(["photo"], "example.jpg");
  await first.addFiles([file]);
  const [photo] = first.getSnapshot().photos;
  const second = new PhotoLibrary(decode);
  assert.deepEqual(second.getSnapshot(), { photos: [], progress: null, notice: null });
  first.dispose();
  assert.equal(resolveObjectURL(photo.url), undefined);
  assert.equal(resolveObjectURL(photo.thumbnailUrl), undefined);
  await second.addFiles([file]);
  assert.equal(second.getSnapshot().photos[0].name, file.name);
  second.dispose();
  assert.equal(databaseAccesses, 0);
});

test("re-selecting a session photo through a folder fills only its missing path", async () => {
  let decodes = 0;
  const library = new PhotoLibrary(async (file, id) => {
    decodes++;
    return makePhoto(file, id);
  });
  const file = new File(["image"], "01.jpg");
  await library.addFiles([file]);
  const [first] = library.getSnapshot().photos;
  for (const folder of ["원본", "다른 폴더"]) {
    await library.addFiles([withPhotoPath(new File(["image"], file.name), folder + "/" + file.name)]);
    assert.deepEqual(library.getSnapshot().photos, [{ ...first, relativePath: "원본/01.jpg" }]);
  }
  assert.equal(decodes, 1);
  library.dispose();
});

test("same-name collision, duplicate, failure and reimport are handled independently", async () => {
  const calls: string[] = [];
  const library = new PhotoLibrary(async (file, id) => {
    calls.push(file.name);
    if (!file.size) throw new Error("unreadable");
    return makePhoto(file, id);
  });
  const original = new File(["AAA"], "IMG.jpg");
  const copy = new File(["AAA"], original.name);
  const other = new File(["BBB"], original.name);
  const corrupt = new File([], "broken.jpg");
  await library.addFiles([original, copy, other, corrupt]);
  const { photos, progress, notice } = library.getSnapshot();
  assert.equal(photos.length, 2);
  assert.notEqual(photos[0].id, photos[1].id);
  assert.deepEqual(calls, ["IMG.jpg", "IMG.jpg", "broken.jpg"]);
  assert.match(notice!, /이미 추가한 사진 1장/);
  assert.match(notice!, /broken.jpg/);
  assert.equal(progress, null);
  library.removePhoto(photos[0].id);
  assert.equal(resolveObjectURL(photos[0].url), undefined);
  assert.equal(resolveObjectURL(photos[0].thumbnailUrl), undefined);
  await library.addFiles([original]);
  assert.equal(library.getSnapshot().photos.length, 2);
  assert.equal(library.getSnapshot().notice, null);
  library.dispose();
});

test("overlapping selections preserve order and publish each batch once", async () => {
  const library = new PhotoLibrary(async (file, id) => makePhoto(file, id));
  const snapshots: string[][] = [];
  let previous = library.getSnapshot().photos;
  library.subscribe(() => {
    const { photos } = library.getSnapshot();
    if (previous === photos) return;
    previous = photos;
    snapshots.push(photos.map(photo => photo.name));
  });
  const a = library.addFiles([new File(["a"], "1.png"), new File(["b"], "2.png")]);
  const b = library.addFiles([new File(["c"], "3.png")]);
  assert.equal(library.getSnapshot().progress?.total, 3);
  await Promise.all([a, b]);
  assert.deepEqual(snapshots, [["1.png", "2.png"], ["1.png", "2.png", "3.png"]]);
  library.dispose();
});

test("removal during import stays effective when the batch finishes", async () => {
  let announceStart!: () => void;
  const started = new Promise<void>(resolve => { announceStart = resolve; });
  let finish!: () => void;
  const paused = new Promise<void>(resolve => { finish = resolve; });
  const library = new PhotoLibrary(async (file, id) => {
    if (file.name === "pause.png") {
      announceStart();
      await paused;
    }
    return makePhoto(file, id);
  });
  await library.addFiles([new File(["x"], "old.png")]);
  const original = library.getSnapshot().photos[0];
  const adding = library.addFiles([new File(["y"], "new.png"), new File(["z"], "pause.png")]);
  await started;
  library.removePhoto(original.id);
  assert.deepEqual(library.getSnapshot().photos, []);
  finish();
  await adding;
  assert.deepEqual(library.getSnapshot().photos.map(photo => photo.name), ["new.png", "pause.png"]);
  assert.equal(resolveObjectURL(original.url), undefined);
  library.dispose();
});

test("disposing an in-flight decode releases late results and protects a new session", async () => {
  let announceStart!: () => void;
  const started = new Promise<void>(resolve => { announceStart = resolve; });
  let complete!: (photo: LibraryPhoto) => void;
  const decoder = new Promise<LibraryPhoto>(resolve => { complete = resolve; });
  const library = new PhotoLibrary(async (file, id) => {
    if (file.name === "slow.jpg") {
      announceStart();
      return decoder;
    }
    return makePhoto(file, id);
  });

  const slow = new File(["s"], "slow.jpg");
  const importing = library.addFiles([slow]);
  await started;
  library.dispose();
  await library.addFiles([new File(["n"], "new.jpg")]);
  const late = makePhoto(slow, "old");
  complete(late);
  await importing;
  assert.deepEqual(library.getSnapshot().photos.map(photo => photo.name), ["new.jpg"]);
  assert.equal(resolveObjectURL(late.url), undefined);
  assert.equal(resolveObjectURL(late.thumbnailUrl), undefined);
  library.dispose();
});

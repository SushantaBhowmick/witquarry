import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertStorageKey, LocalStorage } from './storage.js';

describe('LocalStorage', () => {
  let root: string;
  let storage: LocalStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'witquarry-storage-'));
    storage = new LocalStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('uploads, reads, checks and deletes an object', async () => {
    const key = 'avatars/users/0b8f2c9e-1111-4c4c-8888-000000000001.webp';
    await storage.put(key, Buffer.from('image'), 'image/webp');
    expect(await storage.exists(key)).toBe(true);
    expect((await storage.get(key))?.toString()).toBe('image');

    await storage.delete(key);
    expect(await storage.exists(key)).toBe(false);
    expect(await storage.get(key)).toBeNull();
    await expect(storage.delete(key)).resolves.toBeUndefined();
  });

  it('never overwrites an existing object', async () => {
    const key = 'categories/fixed.webp';
    await storage.put(key, Buffer.from('first'), 'image/webp');
    await expect(storage.put(key, Buffer.from('second'), 'image/webp')).rejects.toThrow(
      'Object storage is unavailable',
    );
    expect((await storage.get(key))?.toString()).toBe('first');
  });

  it.each([
    '../escape.webp',
    'avatars/../../escape.webp',
    '/absolute.webp',
    'C:/windows.webp',
    'avatars\\users\\x.webp',
    'Avatars/Upper.webp',
    'avatars/no-extension',
    'avatars//double.webp',
    'avatars/./dot.webp',
    `${'a'.repeat(200)}.webp`,
  ])('rejects the unsafe key %s', async (key) => {
    expect(() => assertStorageKey(key)).toThrow('Invalid storage key');
    await expect(storage.get(key)).rejects.toThrow('Invalid storage key');
  });
});

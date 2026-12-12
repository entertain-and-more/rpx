import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function getDataRoot(): string {
  const configured = process.env.RPX_DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), 'data');
}

export function resolveSafePath(baseDir: string, relativePath: string): string {
  if (typeof relativePath !== 'string' || relativePath.includes('\0')) {
    throw new Error('Ungültiger Dateipfad.');
  }
  const cleaned = relativePath.replace(/^[/\\]+/, '');
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleaned);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Ungültiger Dateipfad außerhalb des zulässigen Verzeichnisses.');
  }
  return resolvedTarget;
}

export function atomicWriteFileSync(
  targetPath: string,
  content: string | Uint8Array,
  options?: { mode?: number }
): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const buf = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
  let fd: number | undefined;
  try {
    fd = fs.openSync(tmpPath, 'w', options?.mode ?? 0o666);
    let offset = 0;
    while (offset < buf.length) {
      offset += fs.writeSync(fd, buf, offset, buf.length - offset);
    }
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close cleanup errors
      }
    }
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore temp cleanup errors
    }
    throw err;
  }
}

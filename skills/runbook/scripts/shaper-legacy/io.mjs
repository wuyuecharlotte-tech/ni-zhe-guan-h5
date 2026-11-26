import { lstat, readFile, mkdir, open, rename, unlink } from 'node:fs/promises';
import { resolve, relative, dirname, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
export class LegacyError extends Error {
    code;
    details;
    constructor(code, message, details) {
        super(message);
        this.code = code;
        this.details = details;
    }
}
export function fail(code, message, details) { throw new LegacyError(code, message, details); }
export function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
export function errorCode(error) { return isRecord(error) && typeof error.code === 'string' ? error.code : undefined; }
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const redact = (value) => String(value).replace(/shaper_tk_[\w-]+/g, '[隐藏]');
// Refuse symlinks in every component, including non-existent write targets.
export async function safePath(root, name) {
    if (typeof name !== 'string' || !name || name.includes('\\') || name.includes('\0'))
        fail('UNSAFE_PATH', '文件路径无效');
    const path = resolve(root, name), part = relative(root, path);
    if (!part || part.startsWith(`..${sep}`) || part === '..' || resolve(root, part) !== path)
        fail('UNSAFE_PATH', '文件必须位于指定目录内');
    let current = root;
    for (const item of part.split(sep)) {
        current = resolve(current, item);
        const info = await lstat(current).catch((e) => { if (errorCode(e) === 'ENOENT')
            return null; throw e; });
        if (info?.isSymbolicLink())
            fail('UNSAFE_PATH', '拒绝读取或更新符号链接');
    }
    return path;
}
export async function optionalFile(root, name, maxBytes = 2 * 1024 * 1024) {
    const path = await safePath(root, name);
    const info = await lstat(path).catch((e) => { if (errorCode(e) === 'ENOENT')
        return null; throw e; });
    if (!info)
        return null;
    if (!info.isFile() || info.size > maxBytes)
        fail('INVALID_FILE', `文件不是普通文件或超过大小限制：${name}`);
    return readFile(path);
}
export async function jsonFile(root, name) {
    const bytes = await optionalFile(root, name);
    if (bytes === null)
        return null;
    try {
        const value = JSON.parse(bytes.toString('utf8'));
        if (!isRecord(value))
            fail('INVALID_JSON', `JSON 必须是对象：${name}`);
        return value;
    }
    catch {
        fail('INVALID_JSON', `JSON 文件无法解析：${name}`);
    }
}
export async function atomicWrite(root, name, bytes, mode = 0o600) {
    const path = await safePath(root, name);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await safePath(root, name);
    const temp = `${path}.${randomUUID()}.tmp`;
    const file = await open(temp, 'wx', mode);
    try {
        await file.writeFile(bytes);
        await file.sync();
    }
    finally {
        await file.close();
    }
    try {
        await rename(temp, path);
    }
    finally {
        await unlink(temp).catch((e) => { if (errorCode(e) !== 'ENOENT')
            throw e; });
    }
}
export const writeJson = (root, name, value) => atomicWrite(root, name, JSON.stringify(value, null, 2) + '\n');

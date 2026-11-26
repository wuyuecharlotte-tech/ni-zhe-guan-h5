import { realpath, mkdir, lstat } from 'node:fs/promises';
import { resolve, join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { fail, hash, jsonFile, optionalFile, safePath } from './io.mjs';
const identityFiles = ['activity.json', 'meta.json', 'activity/activity.manifest.json'];
export const packagedScripts = ['skills/runbook/scripts/platform-capability.mjs', 'skills/runbook/scripts/notify-dingtalk.mjs'];
// Extract only literal constants from known files. Never evaluate project code.
export function packagedValue(text, name) {
    const match = text.match(new RegExp(`^const ${name} = (["'])([^"'\\r\\n]*)\\1;?\\s*$`, 'm'));
    const value = match?.[2];
    return value && !value.startsWith('__') ? value : null;
}
export async function project(directory) {
    const root = await realpath(resolve(directory));
    const ids = new Set();
    let legacy = false;
    for (const name of identityFiles) {
        const data = await jsonFile(root, name);
        for (const id of [data?.activityId, data?.appId, data?.applicationId]) {
            if (typeof id === 'string' && id) {
                ids.add(id);
                legacy = true;
            }
        }
    }
    const scripts = [];
    for (const name of packagedScripts) {
        const data = await optionalFile(root, name);
        if (!data)
            continue;
        const text = data.toString('utf8');
        scripts.push({ name, text });
        const id = packagedValue(text, 'PACKAGED_PROJECT_ID');
        if (id && id !== 'workspace') {
            ids.add(id);
            legacy = true;
        }
    }
    const agents = (await optionalFile(root, 'AGENTS.md'))?.toString('utf8') ?? '';
    legacy ||= agents.includes('<!-- COLORBOX:START -->') || !!await optionalFile(root, 'skills/act-cloudbase/SKILL.md');
    if (await optionalFile(root, '.shaper/project.json') || agents.includes('<!-- shaper:project -->'))
        fail('PROJECT_MODE_CONFLICT', '发现新版绑定或指导，请先核对项目归属；不会混用新旧流程');
    if (!legacy)
        fail('NOT_LEGACY_PROJECT', '未识别为旧下载项目；不会初始化或修改此目录');
    if (ids.size !== 1)
        fail('APP_ID_CONFLICT', '旧项目应用标识缺失或冲突；请在原项目根目录执行');
    const appId = [...ids][0];
    if (!appId || !/^app_[a-zA-Z0-9_-]{1,100}$/.test(appId))
        fail('UNSUPPORTED_LEGACY_ID', '此历史项目标识尚未支持，请保留原流程');
    return { root, appId, scripts };
}
export async function stateDirectory(context, base = join(homedir(), '.shaper-legacy')) {
    // State and backups live outside skill discovery and project packaging paths.
    const requested = resolve(base);
    await mkdir(dirname(requested), { recursive: true, mode: 0o700 });
    // Canonicalize OS aliases (macOS /var -> /private/var), but reject links
    // at and below the actual state directory.
    const parent = await safePath(await realpath(dirname(requested)), basename(requested));
    await mkdir(parent, { recursive: true, mode: 0o700 });
    if ((await lstat(parent)).isSymbolicLink())
        fail('UNSAFE_PATH', '维护状态目录不能是符号链接');
    const path = await safePath(parent, `workspaces/${hash(context.root)}`);
    await mkdir(path, { recursive: true, mode: 0o700 });
    return path;
}
export function serverOrigin(value) {
    if (typeof value !== 'string')
        fail('INVALID_SERVER', '旧包缺少有效的平台地址');
    let url;
    try {
        url = new URL(value);
    }
    catch {
        fail('INVALID_SERVER', '旧包缺少有效的平台地址');
    }
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
        !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
        fail('INVALID_SERVER', '平台地址必须为 HTTPS origin（本机调试除外）');
    return url.origin;
}

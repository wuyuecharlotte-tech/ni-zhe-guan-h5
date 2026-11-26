import { fail, jsonFile, redact, writeJson, isRecord } from './io.mjs';
import { packagedValue, serverOrigin, stateDirectory, project } from './project.mjs';
export const operations = ['datasets', 'fields', 'table', 'timeseries', 'event', 'profile'];
const parameterNames = new Set(['applicationId', 'dataset', 'field', 'query', 'start', 'end', 'statsPeriod', 'sort', 'per_page', 'cursor', 'collection', 'yAxis', 'interval', 'id', 'routing_hint']);
export async function credentials(context, { stateBase, env = process.env, stored = true } = {}) {
    const pairs = [];
    const record = await jsonFile(context.root, 'credentials.json');
    if (record?.aiGameServerUrl)
        pairs.push({ server: record.aiGameServerUrl, token: record.shaperToken, source: 'credentials.json' });
    for (const script of context.scripts) {
        const server = packagedValue(script.text, 'PACKAGED_API_BASE');
        if (server)
            pairs.push({ server, token: packagedValue(script.text, 'PACKAGED_SHAPER_TOKEN'), source: script.name });
    }
    const origins = new Set(pairs.map(pair => serverOrigin(pair.server)));
    if (origins.size > 1)
        fail('SERVER_CONFLICT', '旧包包含不同平台地址，停止发送凭据');
    const origin = [...origins][0];
    if (env.SHAPER_TOKEN || env.AI_GAME_SERVER_URL) {
        if (!env.SHAPER_TOKEN || !env.AI_GAME_SERVER_URL)
            fail('AUTH_ENV_PAIR_REQUIRED', '环境覆盖必须同时提供平台地址和凭据，不在命令行或对话中传 Token');
        const server = serverOrigin(env.AI_GAME_SERVER_URL);
        if (origin && server !== origin)
            fail('SERVER_CONFLICT', '环境平台与当前项目不一致');
        return checked({ server, token: env.SHAPER_TOKEN.trim(), source: 'environment' });
    }
    if (stored) {
        const saved = await jsonFile(await stateDirectory(context, stateBase), 'credentials.json');
        if (saved) {
            if (saved.appId !== context.appId || !origin || saved.server !== origin)
                fail('CREDENTIAL_SCOPE_CONFLICT', '恢复的凭据与当前应用或平台不一致');
            return checked({ server: saved.server, token: saved.token, source: 'restored' });
        }
    }
    const pair = pairs.find(item => typeof item.token === 'string' && item.token.startsWith('shaper_tk_'));
    if (!pair)
        fail('AUTH_REQUIRED', '未找到旧包有效格式的凭据，请运行 auth login；不要将 Token 粘贴进对话');
    return checked({ ...pair, server: serverOrigin(pair.server) });
}
function checked(value) {
    if (typeof value.token !== 'string' || !/^shaper_tk_[a-zA-Z0-9_-]{16,256}$/.test(value.token))
        fail('AUTH_REQUIRED', '旧凭据格式无效，请按原流程恢复授权');
    return { server: serverOrigin(value.server), token: value.token, source: value.source };
}
async function responseJson(response) {
    const reader = response.body?.getReader();
    if (!reader)
        fail('INVALID_RESPONSE', '平台响应为空');
    const parts = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            total += value.length;
            if (total > 512 * 1024) {
                await reader.cancel();
                fail('RESPONSE_TOO_LARGE', '平台响应过大，请缩小查询范围');
            }
            parts.push(Buffer.from(value));
        }
    }
    finally {
        reader.releaseLock();
    }
    try {
        const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (!isRecord(value))
            fail('INVALID_RESPONSE', '平台响应必须是对象');
        return value;
    }
    catch {
        fail('INVALID_RESPONSE', `平台响应无法解析（HTTP ${response.status}）`);
    }
}
async function request(auth, path, input, fetcher) {
    const url = new URL(path, auth.server);
    for (const [key, value] of Object.entries(input))
        for (const item of Array.isArray(value) ? value : [value])
            url.searchParams.append(key, String(item));
    let response;
    try {
        response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(60000), headers: { 'X-Shaper-Token': auth.token, Accept: 'application/json' } });
    }
    catch {
        fail('NETWORK_ERROR', '平台请求失败或超时；没有切换身份或平台，请稍后重试');
    }
    const body = await responseJson(response);
    if (!response.ok) {
        if (response.status === 401)
            fail('AUTH_REQUIRED', '旧授权失效，请运行 auth login 恢复原应用授权');
        if (response.status === 403 || response.status === 404)
            fail('ACCESS_DENIED', '无权访问当前应用或操作未开放；不会换应用或初始化新版项目');
        fail('PLATFORM_ERROR', `平台查询失败（HTTP ${response.status}）`, { code: typeof body.code === 'string' ? redact(body.code).slice(0, 100) : undefined });
    }
    return body;
}
export async function authStatus(context, options = {}) {
    const auth = options.auth ?? await credentials(context, options);
    const fetcher = options.fetcher ?? fetch;
    // Identity and application access are separately verified by the platform.
    await request(auth, '/api/v1/me', {}, fetcher);
    await request(auth, '/api/ai-code/capabilities/explore/datasets', { applicationId: context.appId }, fetcher);
    return { status: 'authorized', applicationId: context.appId, server: auth.server, credentialSource: auth.source,
        verifiedCapabilities: ['diagnostics:read'], note: '仅验证诊断访问；不代表拥有发布、云部署或历史源码权限' };
}
function assertQueryInput(input) {
    if (!isRecord(input) || Object.keys(input).some(key => !parameterNames.has(key)) ||
        Object.values(input).some(value => !(typeof value === 'string' || typeof value === 'number' && Number.isFinite(value) || Array.isArray(value) && value.every((item) => typeof item === 'string'))))
        fail('INVALID_INPUT', '包含不支持的诊断参数');
}
export async function diagnostics(context, operation, input = {}, options = {}) {
    const selected = operations.find(candidate => candidate === operation);
    if (!selected)
        fail('INVALID_OPERATION', '仅支持 datasets、fields、table、timeseries、event、profile');
    assertQueryInput(input);
    if (input.applicationId && input.applicationId !== context.appId)
        fail('APP_ID_CONFLICT', '查询应用与当前项目不一致');
    const auth = await credentials(context, options);
    return request(auth, `/api/ai-code/capabilities/explore/${selected}`, { ...input, applicationId: context.appId }, options.fetcher ?? fetch);
}
export async function authLogin(context, from, options = {}) {
    // Browser authorization stays on the existing application/download page.
    // Import only identity, never replace project files with the new download.
    if (!from)
        return originalAuthorization(context);
    const source = await project(from);
    if (source.appId !== context.appId)
        fail('APP_ID_CONFLICT', '恢复包必须属于当前应用');
    const auth = await credentials(source, { ...options, stored: false, env: {} });
    const recovery = await originalAuthorization(context);
    if (new URL(recovery.authorizationUrl).origin !== auth.server)
        fail('SERVER_CONFLICT', '恢复包与当前项目不属于同一平台');
    const result = await authStatus(context, { ...options, auth });
    await writeJson(await stateDirectory(context, options.stateBase), 'credentials.json', { schemaVersion: 1, appId: context.appId, server: auth.server, token: auth.token });
    return { ...result, credentialSource: 'restored', note: '已恢复维护工具授权；原技能、业务凭据和绑定未改写' };
}
async function originalAuthorization(context) {
    const record = await jsonFile(context.root, 'credentials.json');
    const base = record?.aiGameServerUrl ?? context.scripts.map(s => packagedValue(s.text, 'PACKAGED_API_BASE')).find(Boolean);
    const server = serverOrigin(base);
    return { status: 'awaiting_original_authorization', applicationId: context.appId,
        authorizationUrl: new URL(`/applications/${encodeURIComponent(context.appId)}`, server).href,
        next: '在原应用页面登录并重新下载、解压该应用技能包，然后执行 auth login --from <新包根目录>。工具只导入经验证的凭据，不搬迁代码或技能。' };
}

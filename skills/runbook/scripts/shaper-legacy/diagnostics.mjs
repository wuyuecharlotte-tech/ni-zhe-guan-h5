#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { dirname, basename, resolve } from 'node:path';
import { project } from './project.mjs';
import { diagnostics } from './client.mjs';
import { jsonFile, redact, fail, LegacyError, errorCode } from './io.mjs';
// Resolve against the installed entry, not the caller's current directory.
async function main() {
    const [operation = '', inputFile, ...extra] = process.argv.slice(2);
    if (extra.length)
        fail('INVALID_ARGUMENT', '用法：node skills/runbook/scripts/shaper-legacy/diagnostics.mjs <操作> [参数.json]');
    const context = await project(fileURLToPath(new URL('../../../../', import.meta.url)));
    const input = inputFile ? await jsonFile(dirname(resolve(inputFile)), basename(inputFile)) : {};
    if (inputFile && input === null)
        fail('INPUT_NOT_FOUND', '参数文件不存在');
    const result = await diagnostics(context, operation, input);
    process.stdout.write(redact(JSON.stringify(result, null, 2)) + '\n');
}
main().catch((error) => {
    process.stderr.write(JSON.stringify({ code: errorCode(error) ?? 'DIAGNOSTICS_FAILED', message: error instanceof LegacyError ? redact(error.message) : '诊断失败，请检查项目和平台状态' }) + '\n');
    process.exitCode = 1;
});

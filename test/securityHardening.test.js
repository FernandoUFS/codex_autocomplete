const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { isSensitivePath, isSafeLocalFile } = require('../out/completion/sensitiveFiles');
const { RecencyContextStore, buildExtraContextFromText } = require('../out/completion/contextEnrichmentCore');
const { CodexProvider } = require('../out/api/codexProvider');

test('blocks common credential paths and allows ordinary source files', () => {
  for (const name of ['/app/.env', '/app/.env.local', '/app/key.pem', '/home/user/.ssh/config', '/home/user/.aws/credentials', '/app/credentials.json', '/app/service-account.json']) {
    assert.equal(isSensitivePath(name), true, name);
  }
  for (const name of ['/app/environment.ts', '/app/src/auth.ts', '/app/.envoy/config']) {
    assert.equal(isSensitivePath(name), false, name);
  }
});

test('rejects remote, missing, and symlinked credential files before reading', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-security-'));
  try {
    const secret = path.join(dir, '.env');
    const alias = path.join(dir, 'config.txt');
    const source = path.join(dir, 'source.ts');
    await fs.writeFile(secret, 'secret');
    await fs.writeFile(source, 'source');
    await fs.symlink(secret, alias);
    assert.equal(await isSafeLocalFile('file', alias), false);
    assert.equal(await isSafeLocalFile('file', source), true);
    assert.equal(await isSafeLocalFile('file', path.join(dir, 'missing')), false);
    assert.equal(await isSafeLocalFile('vscode-remote', source), false);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('never retains or enriches requests with credential files', () => {
  const store = new RecencyContextStore();
  const entry = { filePath: '/project/.env.local', languageId: 'plaintext', prefix: 'SECRET', suffix: '', selection: '' };
  store.recordContext(entry);
  assert.deepEqual(store.getRecentEntries('/project/app.ts'), []);
  assert.equal(buildExtraContextFromText({text: '', recentEntries: [entry]}), undefined);
});

test('rejects arbitrary endpoints even if a caller bypasses settings', () => {
  const tokenManager = { getAccessToken: async () => 'token' };
  for (const endpoint of ['https://evil.example', 'https://api.openai.com.evil.example/v1/responses', 'https://api.openai.com/v1/responses?redirect=evil', 'http://api.openai.com/v1/responses']) {
    assert.throws(() => new CodexProvider({endpoint, model: 'test', tokenManager}), /Unsupported completion endpoint/);
  }
  for (const endpoint of ['https://api.openai.com/v1/responses', 'https://chatgpt.com/backend-api/codex/responses']) {
    assert.doesNotThrow(() => new CodexProvider({endpoint, model: 'test', tokenManager}));
  }
});

test('completion fetch rejects redirects', async () => {
  const previousFetch = global.fetch;
  let options;
  global.fetch = async (_url, init) => { options = init; throw new Error('fetch stopped'); };
  try {
    const provider = new CodexProvider({endpoint: 'https://api.openai.com/v1/responses', model: 'test', tokenManager: {getAccessToken: async () => 'token'}});
    await assert.rejects(async () => {
      for await (const _chunk of provider.streamCompletion({prefix: '', suffix: '', languageId: 'typescript', filePath: '/app/file.ts'}, new AbortController().signal)) { /* no response */ }
    }, /fetch stopped/);
    assert.equal(options.redirect, 'error');
  } finally { global.fetch = previousFetch; }
});

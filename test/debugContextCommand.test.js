require('./helpers/registerVscode.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const vscode = require('vscode');
const { activate } = require('../out/extension.js');
const { getCodexLogLevel } = require('../out/logging/codexLogger.js');

test('activation disables logging and does not register context-dumping commands', async () => {
  const commands = [];
  const register = vscode.commands.registerCommand;
  vscode.commands.registerCommand = (id, handler) => {
    commands.push(id);
    return register(id, handler);
  };
  const context = { secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} }, subscriptions: [] };
  try {
    await activate(context);
    assert.equal(getCodexLogLevel(), 'off');
    for (const id of ['debugContext', 'debugCompletion', 'debugAutocompleteBulkTest', 'debugResponseTimeTest']) {
      assert.equal(commands.includes(`codexAutocomplete.${id}`), false, id);
    }
  } finally {
    vscode.commands.registerCommand = register;
    for (const item of context.subscriptions) item.dispose?.();
  }
});

test('inline provider rejects a credential file before reading document text', async () => {
  const { InlineCompletionProvider } = require('../out/completion/inlineProvider.js');
  let read = false;
  const provider = new InlineCompletionProvider({ streamCompletion() { throw new Error('must not send'); } });
  const result = await provider.provideInlineCompletionItems(
    { uri: { scheme: 'file', fsPath: '/project/.env' }, languageId: 'plaintext', getText() { read = true; throw new Error('must not read'); } },
    { line: 0, character: 0 }, {}, { isCancellationRequested: false },
  );
  assert.deepEqual(result, []);
  assert.equal(read, false);
});

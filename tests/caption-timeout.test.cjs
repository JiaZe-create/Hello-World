/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { createGoogle } = require('@ai-sdk/google');

function loadModule(path, globals = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    exports,
    require: name => name === 'server-only' ? {} : require(name),
    ...globals,
  });
  return exports;
}

const { captionFailure } = loadModule('lib/ai/errors.ts');

// Use the installed SDK and Google adapter. Only the HTTP response and clock
// are controlled, so no provider key, quota or public caption is involved.
function simulate(responseMs) {
  let calls = 0;
  let deadline;
  const abort = new AbortController();
  const { generateCaption } = loadModule('lib/ai/captions.ts', {
    AbortSignal: { timeout(ms) { deadline = ms; return abort.signal; } },
  });
  const google = createGoogle({
    apiKey: 'test-only',
    fetch: async (_url, options) => {
      calls++;
      if (responseMs >= deadline) {
        abort.abort(new DOMException('Provider deadline exceeded', 'TimeoutError'));
        options.signal.throwIfAborted();
      }
      return Response.json({
        candidates: [{ content: { role: 'model', parts: [{ text: '  Campus joke.  ' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 4, totalTokenCount: 24 },
      });
    },
  });
  const result = generateCaption('A weekend walk through the city.', { model: google('gemini-3.8-flash') });
  return { result, calls: () => calls, deadline: () => deadline };
}

test('a reply after the old 25-second limit completes with one provider request', async () => {
  const run = simulate(32_000);
  const saved = await run.result;
  assert.equal(saved.caption, 'Campus joke.');
  assert.equal(saved.output_tokens, 4);
  assert.equal(run.calls(), 1);
});

test('a stalled request aborts with time left to persist failure in the Lab', async () => {
  const run = simulate(60_000);
  await assert.rejects(run.result, error => captionFailure(error).code === 'AI_TIMEOUT');
  assert.equal(run.deadline(), 45_000);
  assert.equal(run.calls(), 1);
});

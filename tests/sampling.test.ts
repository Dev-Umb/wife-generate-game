import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatRequest } from '../story/sampling.ts';
import { gameRequest } from '../scripts/aimon.ts';
import { createModel, defaults } from '../story/model.ts';
import { together, director, writer } from '../story/collaboration.ts';

const options = {
  name: 'scene',
  data: {},
  instruction: '说一个字',
  fields: { word: '一个字' },
  maxTokens: 256,
  temperature: 0,
};
const payload = {
  kind: 'text',
  model: writer,
  instruction: '问候',
  prompt: '早',
  temperature: 0.79,
  maxTokens: 330,
};
test('task budgets reach both Aimon aliases, zero is a valid temperature, attempts stay distinct', async () => {
  const sent: Record<string, unknown>[] = [];
  const model = createModel(together, async (b) => {
    const spec = gameRequest(b as Record<string, unknown>);
    assert.ok(spec?.data && 'messages' in spec.data);
    sent.push(spec.data);
    return { result: '{"word":"早"}' };
  });
  await model.ask({ ...options, name: 'limits' });
  for (const temperature of [0.82, 0.98]) await model.ask({ ...options, temperature });
  assert.deepEqual(
    sent.map((x) => [x.model, x.temperature, x.max_tokens]),
    [
      [director, 0, 256 + 1024],
      [writer, 0.82, 256 + 2048],
      [writer, 0.98, 256 + 2048],
    ]
  );
  assert.deepEqual(
    sent.map((x) => x.reasoning_effort),
    [undefined, 'low', 'low']
  );
});
test('Neon keeps a visible scene budget while reserving space for reasoning inside the relay bound', async () => {
  const sent: number[] = [],
    visible: number[] = [];
  const model = createModel(together, async (body) => {
    sent.push((body as typeof payload).maxTokens);
    return { result: '{"word":"早"}' };
  });
  for (const maxTokens of [420, 1250, 3600, 4096])
    await model.ask({ ...options, maxTokens, onContext: (r) => visible.push(r.reserved) });
  assert.deepEqual(visible, [420, 1250, 3600, 4096]);
  assert.deepEqual(sent, [2468, 3298, 4096, 4096]);
});
test('relay rejects unbounded sampling and ignores arbitrary upstream option objects', () => {
  for (const maxTokens of [0, 1.5, -1, 50000, '500', NaN, null, Infinity])
    assert.equal(gameRequest({ ...payload, maxTokens }), undefined);
  for (const temperature of [-1, 1.5, NaN, '0.3', null, Infinity])
    assert.equal(gameRequest({ ...payload, temperature }), undefined);
  const data = gameRequest({ ...payload, top_p: 9, max_tokens: 9000000, extra_body: {}, stream: true })?.data;
  assert.ok(data && 'messages' in data);
  assert.equal(data.max_tokens, 330);
  assert.equal('top_p' in data || 'extra_body' in data, false);
  assert.equal(data.stream, false);
});
const success = () => Response.json({ choices: [{ message: { content: '{"word":"早"}' } }] });
function capture(t: import('node:test').TestContext, respond: (i: number) => Response) {
  const bodies: Record<string, unknown>[] = [];
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return respond(bodies.length);
  };
  return bodies;
}
test('direct OpenAI uses its completion budget and retries exactly once on explicit sampling rejection', async (t) => {
  const sent = capture(t, (i) =>
    i === 1
      ? Response.json(
          {
            error: {
              code: 'unsupported_value',
              param: 'temperature',
              message: 'Only the default (1) value is supported.',
            },
          },
          { status: 400 }
        )
      : success()
  );
  const model = createModel(defaults.openai);
  assert.deepEqual(await model.ask(options), { word: '早' });
  assert.deepEqual(
    sent.map((x) => [x.temperature, x.max_completion_tokens]),
    [
      [0, 256],
      [undefined, 256],
    ]
  );
  assert.deepEqual(sent[0].messages, sent[1].messages);
});
test('no retries on ambiguous 400 or a transient server error', async (t) => {
  const sent = capture(t, (i) =>
    Response.json(
      { error: { message: 'Bad schema: temperature', param: 'response_format' } },
      { status: i === 1 ? 400 : 503 }
    )
  );
  const model = createModel(defaults.openai);
  await assert.rejects(model.ask(options), /400/);
  await assert.rejects(model.ask(options), /503/);
  assert.equal(sent.length, 2);
});
test('a relay fallback drops only the rejected parameter, respects abort and never loops', async () => {
  const spec = gameRequest(payload);
  assert.ok(spec?.data && 'messages' in spec.data);
  const error = () =>
    Response.json({ error: { message: 'Unsupported parameter: max_tokens' } }, { status: 422 });
  const sent: Record<string, unknown>[] = [];
  const fallback = await chatRequest(spec.data, async (b) => {
    sent.push(b);
    return error();
  });
  assert.equal(sent.length, 2);
  assert.deepEqual(fallback.omitted, ['max_tokens']);
  assert.equal(fallback.response.status, 422);
  assert.equal(sent[1].temperature, sent[0].temperature);
  assert.ok(!('max_tokens' in sent[1]));
  assert.equal(spec.data.max_tokens, payload.maxTokens);
  const abort = new AbortController();
  await assert.rejects(
    chatRequest(
      spec.data,
      async (b) => {
        sent.push(b);
        abort.abort();
        return error();
      },
      abort.signal
    ),
    { name: 'AbortError' }
  );
  assert.equal(sent.length, 3);
});
test('the relay distinguishes an exhausted completion from a safety stop or empty success', async () => {
  const { hitOutputLimit } = await import('../scripts/aimon.ts');
  for (const finish_reason of ['length', 'max_tokens', 'MAX_TOKENS']) {
    assert.equal(hitOutputLimit({ choices: [{ finish_reason }] }), true);
  }
  for (const finish_reason of ['stop', 'content_filter', 'refusal', null]) {
    assert.equal(hitOutputLimit({ choices: [{ finish_reason }] }), false);
  }
  assert.equal(hitOutputLimit({}), false);
});

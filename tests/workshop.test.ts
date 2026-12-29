import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import sharp from 'sharp';
import { append, fake, fresh, proposal, world } from './fixtures.ts';
import { command, emptySeed, type Atlas, type Edition } from '../story/types.ts';
import { stagesFor, type Phase, type Ticket, type Materials } from '../story/preparation.ts';
import { PreparationQueue } from '../scripts/preparation.ts';
import { credentialScope, dispatchAimon, gameRequest, RelayFailure } from '../scripts/aimon.ts';
import { SheetError, extractParts, sheetPrompt } from '../scripts/puppet/parts.ts';
import { RigError } from '../scripts/puppet/export.ts';
import { eyeLayers } from '../scripts/puppet/eyes.ts';
import { mapPrompt, objectPrompt, prologuePrompt, type Workshop } from '../scripts/workshop.ts';
import { createAtlas, positions, localLead } from '../story/atlas.ts';
import { memoryScenes } from '../story/moments.ts';
import { assignedModel, banana, director, together } from '../story/collaboration.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import {
  attachStudio,
  detachStudio,
  openWithStudio,
  preparation,
  removePreparations,
  studioJob,
} from '../services/preparation.ts';
import { carried, receive } from '../story/inventory.ts';

const spots = world.places.map((place, i) => ({
  place,
  event: '听海' + i,
  cause: '邻居想听潮声。',
  object: '贝壳' + i,
  provenance: '借给大家的贝壳。',
  use: '放到耳边听。',
  action: '我想借一下贝壳' + i,
}));
const atlas: Atlas = { layout: 1206, spots };
const seed = { ...emptySeed(), playerLook: '单独的外观标记' };
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const rig = { runtime: 'UDJMUlQA', bundle: 'UEsDBAAA', parameters: 53, layers: 11 };
const edition: Edition = { atlas, prologue: png, objects: spots.map(() => png), map: png };
function makeApi(changes: Partial<Workshop> = {}): Workshop {
  return {
    async book() {
      return world;
    },
    async atlas() {
      return atlas;
    },
    async map() {
      return png;
    },
    async objects() {
      return edition.objects!;
    },
    async prologue() {
      return png;
    },
    async parts() {
      return png.split(',')[1];
    },
    async puppet() {
      return { portrait: png, puppet: rig };
    },
    ...changes,
  };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((ok) => {
    resolve = ok;
  });
  return { resolve, promise };
}
const tmp = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'seven-queue-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const submit = (ticket = crypto.randomUUID()) => ({
  ticket,
  action: 'submit',
  input: { seed, mode: 'full', openingNote: 'PRIVATE-ONLY' },
});
async function wait(q: PreparationQueue, ticket: string, phase: Phase = 'ready') {
  for (let i = 0; i < 500; i++) {
    const job = (await q.handle({ ticket, action: 'status' })) as Ticket;
    if (job.phase === phase) return job;
    await delay(2);
  }
  throw Error('job did not reach ' + phase);
}
test('one ticket survives repeated submissions, publishes the book before art, never starts the story', async (t) => {
  const root = tmp(t);
  let plans = 0;
  const gate = deferred<string>();
  const q = new PreparationQueue(
    root,
    makeApi({
      async book(input) {
        plans++;
        assert.ok(!JSON.stringify(input).includes(seed.playerLook));
        return world;
      },
      map: () => gate.promise,
    })
  );
  const input = submit(),
    ticket = input.ticket;
  await q.handle(input);
  await delay(5);
  const status = (await q.handle(input)) as Ticket;
  assert.equal(status.current, 'map');
  assert.equal(status.book?.name, world.name);
  assert.deepEqual(status.atlas, atlas);
  assert.deepEqual(status.done, ['book', 'atlas']);
  assert.equal(plans, 1);
  await assert.rejects(q.handle({ action: 'result', ticket }), /尚未完成/);
  assert.deepEqual(await q.handle({ action: 'status', ticket: crypto.randomUUID() }), { missing: true });
  await assert.rejects(q.handle({ action: 'pause', ticket: '../progress' }), /草稿/);
  const dir = join(root, readdirSync(root)[0]);
  const disk = readFileSync(join(dir, 'progress.json'), 'utf8');
  assert.equal(statSync(dir).mode & 0o077, 0);
  assert.ok(!disk.includes(ticket) && !disk.includes('PRIVATE-ONLY') && !disk.includes(seed.playerLook));
  gate.resolve(png);
  const complete = await wait(q, ticket);
  assert.deepEqual(complete.done, stagesFor('full'));
  q.close();
  const resumed = new PreparationQueue(root, makeApi());
  const result = (await resumed.handle({ action: 'result', ticket })) as Materials;
  assert.deepEqual(result, { edition, puppet: rig, portrait: png, book: world });
  assert.ok(!('turns' in result));
  await resumed.handle({ action: 'remove', ticket });
  assert.deepEqual(readdirSync(root), []);
  resumed.close();
});
test('an interrupted paid operation is paused after restart. Only explicit retry runs missing stages', async (t) => {
  const root = tmp(t),
    input = submit(),
    ticket = input.ticket;
  const stop = async (_: unknown, signal: AbortSignal) => {
    await delay(60000, undefined, { signal });
    return png;
  };
  const q = new PreparationQueue(root, makeApi({ map: stop }));
  await q.handle(input);
  await delay(5);
  q.close();
  let ran = 0;
  const recovered = new PreparationQueue(
    root,
    makeApi({
      async map() {
        ran++;
        return png;
      },
    })
  );
  const state = await wait(recovered, ticket, 'paused');
  assert.match(state.errors.map!, /中断/);
  assert.equal(ran, 0);
  await recovered.handle({ action: 'retry', ticket });
  await wait(recovered, ticket);
  assert.equal(ran, 1);
  recovered.close();
});
test('queue serializes submissions, changes nothing on page detach, and allows a stopped job to be removed', async (t) => {
  const root = tmp(t),
    a = submit(),
    b = submit();
  const gate = deferred<typeof world>();
  let runs = 0;
  const q = new PreparationQueue(
    root,
    makeApi({
      async book() {
        return ++runs === 1 ? gate.promise : world;
      },
    })
  );
  await q.handle(a);
  await q.handle({ ...b, input: { ...b.input, mode: 'text' } });
  await wait(q, b.ticket, 'queued');
  assert.equal(runs, 1);
  await q.handle({ action: 'pause', ticket: a.ticket });
  gate.resolve(world);
  assert.deepEqual((await wait(q, b.ticket)).done, ['book', 'atlas']);
  assert.deepEqual((await wait(q, a.ticket, 'paused')).done, []);
  await q.handle({ action: 'remove', ticket: a.ticket });
  assert.equal(readdirSync(root).length, 1);
  q.close();
});
test('binding can resume without paying for a second sheet or any finished paintings', async (t) => {
  let parts = 0,
    bind = 0;
  const q = new PreparationQueue(
    tmp(t),
    makeApi({
      async parts() {
        parts++;
        return 'sheet-a';
      },
      async puppet(data) {
        assert.equal(data, 'sheet-a');
        if (!bind++) throw new RigError('check the runtime');
        return { portrait: png, puppet: rig };
      },
    })
  );
  const payload = submit(),
    { ticket } = payload;
  await q.handle(payload);
  const failed = await wait(q, ticket, 'failed');
  assert.deepEqual(failed.done, stagesFor('full').slice(0, 6));
  assert.match(failed.errors.puppet!, /runtime/);
  await q.handle({ ticket, action: 'retry' });
  await wait(q, ticket);
  assert.equal(parts, 1);
  assert.equal(bind, 2);
  q.close();
});
test('a bad sheet can be replaced with the local JPEG from an art app. Nothing is uploaded again', async (t) => {
  let count = 0;
  const q = new PreparationQueue(
    tmp(t),
    makeApi({
      async parts() {
        count++;
        return 'unusable';
      },
      async puppet(data) {
        if (data === 'unusable') throw new SheetError('not separated');
        assert.equal(data, '/9j/dGVzdA==');
        return { portrait: png, puppet: rig };
      },
    })
  );
  const payload = submit(),
    { ticket } = payload;
  await q.handle(payload);
  const state = await wait(q, ticket, 'failed');
  assert.ok(!state.done.includes('parts'));
  assert.deepEqual(Object.keys(state.errors), ['parts']);
  await assert.rejects(q.handle({ ticket, action: 'sheet', reference: 'file:///path.jpg' }));
  await q.handle({ ticket, action: 'sheet', reference: 'data:image/jpeg;base64,/9j/dGVzdA==' });
  await wait(q, ticket);
  assert.equal(count, 1);
  q.close();
});
test('a sheet import or keeping an old portrait never implicitly pays for a second map', async (t) => {
  for (const action of ['keep', 'sheet']) {
    let draws = 0,
      binds = 0;
    const q = new PreparationQueue(
      tmp(t),
      makeApi({
        async map() {
          if (++draws === 1) throw new RelayFailure('interrupted');
          return png;
        },
        async puppet(sheet) {
          binds++;
          assert.equal(sheet, '/9j/dGVzdA==');
          return { portrait: png, puppet: rig };
        },
      })
    );
    const payload = submit(),
      { ticket } = payload;
    await q.handle(payload);
    await wait(q, ticket, 'failed');
    const pending = (await q.handle({
      action,
      ticket,
      reference: action === 'sheet' ? 'data:image/jpeg;base64,/9j/dGVzdA==' : undefined,
    })) as Ticket;
    assert.equal(pending.phase, 'paused');
    assert.ok(pending.errors.map);
    assert.equal(draws, 1);
    await q.handle({ action: 'retry', ticket });
    await wait(q, ticket);
    assert.equal(draws, 2);
    assert.equal(binds, action === 'sheet' ? 1 : 0);
    q.close();
  }
});
test('a pending studio job follows the saved book only after a successful opening', async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  attachStudio('draft', 'portrait-job');
  await assert.rejects(
    openWithStudio('draft', 'book', async () => {
      throw Error('disk full');
    })
  );
  assert.equal(studioJob('book'), undefined);
  assert.equal(studioJob('draft'), 'portrait-job');
  await openWithStudio('draft', 'book', async () => {
    assert.equal(studioJob('book'), 'portrait-job');
  });
  assert.equal(studioJob('draft'), undefined);
  assert.equal(studioJob('fork'), undefined);
  detachStudio('book', 'stale');
  assert.equal(studioJob('book'), 'portrait-job');
  const removed: string[] = [];
  t.mock.method(preparation, 'change', async (id: string, action: string) => {
    assert.equal(action, 'remove');
    removed.push(id);
  });
  await removePreparations('book');
  assert.deepEqual(removed, ['portrait-job']);
  assert.equal(store.size, 0);
  attachStudio('other', 'second');
  await removePreparations('other', 'main');
  assert.deepEqual(removed, ['portrait-job', 'main', 'second']);
  assert.equal(store.size, 0);
});
test('manual proof is not rewritten, keep preserves a supplied portrait and a malformed task does not start', async (t) => {
  const root = tmp(t);
  let calls = 0;
  const count = async () => {
    calls++;
    throw new Error('should not call');
  };
  const p = submit();
  const q = new PreparationQueue(root, makeApi({ book: count, parts: count, puppet: count }));
  await assert.rejects(q.handle({ ...p, input: { mode: 'full', seed: {} } }));
  assert.equal(readdirSync(root).length, 0);
  await q.handle({ ...p, input: { book: world, mode: 'keep', seed } });
  assert.deepEqual((await wait(q, p.ticket)).done, stagesFor('keep'));
  assert.equal(calls, 0);
  assert.equal(((await q.handle({ action: 'result', ticket: p.ticket })) as Materials).portrait, undefined);
  q.close();
});
test('public cards use one matching row per distinct location and exclude personal story notes', async () => {
  const cards = {
    events: spots.map((p) => p.event),
    causes: spots.map((p) => p.cause),
    objects: spots.map((p) => p.object),
    origins: spots.map((p) => p.provenance),
    uses: spots.map((p) => p.use),
    actions: spots.map((p) => p.action),
    residents: spots.map((_, i) => '海客' + i),
  };
  const plan = fake(() => cards);
  const a = await createAtlas(plan, { ...world, places: [...world.places, '另一个地方', '前厅'] }, seed);
  assert.equal(assignedModel(together, plan.requests[0].name), director);
  assert.deepEqual(a.spots, spots);
  assert.deepEqual(positions(a), positions(structuredClone(a)));
  assert.notDeepEqual(positions(a), positions({ ...a, layout: (a.layout + 1000) >>> 0 }));
  for (const point of positions(a)) assert.ok(point.x > 8 && point.x < 92 && point.y > 12 && point.y < 86);
  const art = { book: world, seed, atlas: a };
  const output = [
    JSON.stringify(plan.requests[0].data),
    mapPrompt(art),
    objectPrompt(art),
    prologuePrompt(art),
  ].join('');
  for (const privateFact of [seed.playerLook, world.past, world.secret, world.conflict])
    assert.ok(!output.includes(privateFact));
  for (const spot of spots) assert.ok(output.includes(spot.object) && output.includes(spot.place));
  await assert.rejects(
    createAtlas(
      fake(() => ({ ...cards, objects: spots.map(() => spots[0].object) })),
      world,
      seed
    )
  );
  await assert.rejects(
    createAtlas(
      fake(() => ({ ...cards, uses: ['不完整'] })),
      world,
      seed
    )
  );
});
test('arriving offers one local possibility. No assignment of a memory or inventory item without an exchange', () => {
  const s = fresh();
  s.edition = edition;
  const c = command('move');
  assert.ok(localLead(s, c));
  assert.ok(!JSON.stringify(localLead(s, c)).includes(spots[1].object));
  assert.equal(localLead(s, command('begin')), undefined);
  assert.equal(localLead(s, command('move', '我要直接离开')), undefined);
  assert.equal(localLead(s, command('talk', '借一下' + spots[1].object)), undefined);
  assert.equal(carried(s, 'player').length, 0);
  assert.equal(memoryScenes(s).length, 0);
  append(s, c, proposal({ action: '她放下了贝壳0。', cues: ['贝壳0'], item: '贝壳0' }));
  assert.equal(receive(s, s.turns[0]), '');
  assert.equal(localLead(s, command('move')), undefined);
  assert.deepEqual(localLead(s, command('talk', '看看贝壳0'))?.上次在此, [
    1,
    '她放下了贝壳0。',
    s.turns[0].scene.line,
  ]);
  append(s, command('talk'), proposal({ action: '她把贝壳0递给了你。', cues: ['贝壳0'], item: '贝壳0' }));
  assert.equal(receive(s, s.turns[1]), '贝壳0');
  assert.equal(carried(s, 'player').length, 1);
});
test('the gallery follows the fork, the pin and its evidence. Neither off-site notes nor muted turns appear', () => {
  const s = fresh();
  s.edition = edition;
  const add = () => append(s, command(s.turns.length ? 'talk' : 'begin'), proposal());
  add();
  add();
  add();
  add();
  add();
  add();
  const [first, second, privateOne, muted, explicit, last] = s.turns;
  privateOne.remote = true;
  privateOne.scene.line = '';
  second.scene.pivot = { kind: 'choice', quote: '伪造的转折' };
  s.episodes.push(
    {
      id: 'muted',
      source: [muted.id],
      day: 1,
      owner: 'shared',
      title: '已经停用',
      cues: [],
      suppressed: true,
    },
    { id: 'pin', source: [explicit.id], day: 1, owner: 'shared', title: '我很在意', cues: [], pinned: true }
  );
  s.frames[privateOne.id] = s.frames[muted.id] = s.frames[last.id] = png;
  assert.deepEqual(
    memoryScenes(s).map((e) => e.index),
    [0, 1, 4, 5]
  );
  assert.deepEqual(
    memoryScenes(s)
      .filter((e) => e.title)
      .map((e) => e.index),
    [0, 4, 5]
  );
  const fork = forkAt(s, second.id);
  assert.deepEqual(
    memoryScenes(fork).map((e) => e.t.id),
    [first.id, second.id]
  );
  assert.ok(!fork.frames[last.id]);
  assert.deepEqual(fork.edition, edition);
});
test('archives retain cards and the embedded rig, refuse foreign sites, external runtime URLs and misaligned pictures', () => {
  const s = fresh();
  s.edition = edition;
  s.portrait = png;
  s.puppet = rig;
  append(s, command('begin'), proposal());
  const restored = restoreArchive(archiveText(s));
  assert.deepEqual(restored.edition, s.edition);
  assert.deepEqual(restored.puppet, rig);
  const invalid = (ed: object) =>
    assert.throws(() => restoreArchive(JSON.stringify({ ...s, edition: { ...edition, ...ed } })));
  invalid({ objects: [png] });
  invalid({ map: 'file:///not-an-illustration' });
  invalid({ atlas: { ...atlas, spots: [{ ...spots[0], place: '陌生的地点' }] } });
  assert.throws(() =>
    restoreArchive(JSON.stringify({ ...s, puppet: { ...rig, runtime: 'http://remote.test/unsafe.js' } }))
  );
});
test('eye opening geometry moves a converging pair apart and keeps the upper lids on their own layers', async () => {
  const draw = async (cx: number, left: boolean) => {
    const image = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36">
    <ellipse cx="32" cy="20" rx="27" ry="15" fill="white"/>
    <circle cx="${cx}" cy="19" r="13" fill="#392515"/>
    <circle cx="${cx - 5}" cy="14" r="2" fill="white"/>
    <path d="M4 14 Q32 -5 60 14" stroke="#29180e" fill="none" stroke-width="6"/></svg>`)
    )
      .png()
      .toBuffer();
    return eyeLayers(image, left);
  };
  const l = await draw(38, true),
    r = await draw(26, false);
  assert.ok(l.good && r.good);
  assert.ok(l.dx < 0 && r.dx > 0);
  for (const eye of [l, r]) {
    assert.ok(Math.abs(eye.x0 + eye.dx - eye.center) < 2.5);
    for (const layer of [eye.base, eye.stroke, eye.masked]) {
      const { channels } = await sharp(layer).stats();
      assert.equal(channels[3].max, 255);
      assert.equal(channels[3].min, 0);
    }
  }
  assert.ok(Math.abs((await draw(32, true)).dx) <= 2);
  assert.match(sheetPrompt('绿发', ''), /#ff00ff/);
  await assert.rejects(
    extractParts(
      await sharp({ create: { width: 512, height: 384, channels: 3, background: '#00ff00' } })
        .png()
        .toBuffer()
    ),
    SheetError
  );
});
test('the image credential is scoped to game models. A known pre-generation 409 permits ONE unguided retry only', async (t) => {
  const body = { kind: 'art', model: 'gpt-image', prompt: '测试画作', size: '1024x1536' };
  assert.equal(credentialScope({ ...body, model: banana }), 'image');
  assert.equal(gameRequest({ ...body, model: banana, reference: png }), undefined);
  assert.equal(gameRequest({ ...body, model: 'unknown-image-model' }), undefined);
  const previous = process.env.AIMON_IMAGE_API_KEY;
  process.env.AIMON_IMAGE_API_KEY = 'local-test-credential';
  t.after(() => {
    if (previous === undefined) delete process.env.AIMON_IMAGE_API_KEY;
    else process.env.AIMON_IMAGE_API_KEY = previous;
  });
  let code = 'session_restart_required',
    status = 409;
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const model = typeof init.body === 'string' ? JSON.parse(init.body).model : 'edit';
    calls.push(model);
    if (model === banana && calls.length === 2) return Response.json({ data: [{ b64_json: 'data' }] });
    return Response.json({ error: { code } }, { status });
  });
  const result = await dispatchAimon(body);
  assert.equal('model' in result && result.model, banana);
  assert.deepEqual(calls, ['gpt-image', banana]);
  calls.length = 0;
  await assert.rejects(dispatchAimon({ ...body, model: banana }), RelayFailure);
  assert.deepEqual(calls, [banana]);
  calls.length = 0;
  await assert.rejects(dispatchAimon({ ...body, reference: png }), /保留原画/);
  assert.deepEqual(calls, ['edit']);
  calls.length = 0;
  code = 'another_conflict';
  await assert.rejects(dispatchAimon(body), /409/);
  status = 504;
  code = 'session_restart_required';
  await assert.rejects(dispatchAimon(body), /504/);
  assert.deepEqual(calls, ['gpt-image', 'gpt-image']);
});

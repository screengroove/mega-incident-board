import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parseHTML} from 'linkedom';

test('load, refresh, acknowledge and empty state with offline fixtures', async t => {
  const html = await readFile(new URL('../app/index.html', import.meta.url), 'utf8');
  const {document} = parseHTML(html);
  const find = name => document.querySelector(`[data-testid="${name}"]`);
  const newer = {id:'B',region:'EU',service:'booking',summary:'Delayed',severity:'sev1',openedAt:'2026-11-12T09:30:00Z'};
  const older = {...newer,id:'A',openedAt:'2026-11-12T09:00:00Z'};
  let poll, release, ackId, incidents = [older,newer];
  const gate = new Promise(resolve => {release=resolve;});
  let failAck = true;
  const fakeApi = {
    fetchIncidents:async () => { await gate; return {incidents}; },
    ack:async id => { ackId=id; if (failAck) throw Error('offline fixture failure'); return {id}; }
  };
  // Run the actual UI module with local inputs and a controllable clock.
  const source = (await readFile(new URL('../app/app.js',import.meta.url),'utf8'))
    .replace("import { ack, fetchIncidents } from './api.js';","const {ack,fetchIncidents} = api;");
  Function('document','setInterval','api',source)(document,(fn,interval)=>{assert.equal(interval,2000);poll=fn;},fakeApi);
  assert.ok(find('loader'));
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(find('loader'),null);
  assert.deepEqual(Array.from(document.querySelectorAll('[data-id]'),el=>el.dataset.id),['B','A']);
  assert.equal(document.querySelector('time').getAttribute('datetime') ?? document.querySelector('time').dateTime,newer.openedAt);
  await find('ack').onclick();
  assert.match(document.querySelector('[role=alert]').textContent,/failed/);
  assert.equal(find('acked'),null);
  failAck=false;
  await find('ack').onclick();
  assert.equal(ackId,'B');
  await poll();
  assert.ok(find('acked'));
  incidents=[];
  await poll();
  assert.equal(find('empty').hidden,false);
});

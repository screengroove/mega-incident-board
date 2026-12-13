import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const url = process.env.BOARD_URL;
if (!url) throw Error('Set BOARD_URL to the deployed board');
await mkdir('evidence', {recursive:true});
const browser = await chromium.launch();
try {
  const size = {width:1280,height:900};
  const context = await browser.newContext({viewport:size, recordVideo:{dir:'evidence', size}});
  const page = await context.newPage();
  const start = Date.now();
  await page.goto(url);
  await page.getByTestId('incident-row').first().waitFor();
  const first = page.getByTestId('incident-row').first();
  const intended = await first.getAttribute('data-id');
  const button = page.getByRole('button', {name:'Acknowledge '+intended, exact:true});
  await button.hover();
  const target = await button.boundingBox();
  const pointer = {x:target.x+target.width/2,y:target.y+target.height/2};
  const bar = page.getByTestId('new-bar');
  await bar.waitFor({state:'visible',timeout:120000});
  if (await first.getAttribute('data-id') !== intended) throw Error('Visible row moved on arrival');
  const underPointer = await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('[data-id]')?.dataset.id,pointer);
  const ackResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/ack') && response.ok());
  await page.mouse.click(pointer.x,pointer.y);
  const ack = await (await ackResponse).json();
  const atSeconds = Math.floor((Date.now()-start)/1000);
  const row = page.getByTestId('incident-row').filter({has:page.locator('[data-testid="acked"]')}).filter({hasText:ack.id});
  await row.waitFor();
  if (underPointer !== ack.id || !ack.receipt) throw Error('Incident acknowledgment was not verified');
  await bar.click();
  const incoming = await first.getAttribute('data-id');
  if (incoming === intended) throw Error('Waiting incident did not enter the list');
  const sha = (await page.getByTestId('build-sha').textContent()).trim();
  await page.waitForTimeout(2400);
  const video = page.video();
  await context.close();
  await video.saveAs(resolve('evidence/board.webm'));
  await video.delete();
  await writeFile('evidence/proof.json',JSON.stringify({id:ack.id,intended,incoming,atSeconds,sha,receipt:ack.receipt})+'\n',{mode:0o600});
} finally {
  await browser.close();
}

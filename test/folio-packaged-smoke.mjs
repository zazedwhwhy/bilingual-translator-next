import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const executable = resolve(process.argv[2]);
const { version } = JSON.parse(await readFile(new URL('../desk/package.json', import.meta.url)));
const helper = JSON.parse(await readFile(new URL('../desk/browser/manifest.json', import.meta.url)));
const profile = await mkdtemp(join(tmpdir(), 'folio-package-'));
const token = randomBytes(24).toString('hex');
await writeFile(join(profile, 'browser-pairing'), token, { mode: 0o600 });
const child = spawn(executable, [], {
  env: { ...process.env, FOLIO_TEST_USER_DATA_DIR: profile },
  stdio: 'inherit',
});
const closed = new Promise(resolveClose => {
  child.once('error', error => resolveClose(error.message));
  child.once('exit', (code, signal) => resolveClose(signal ?? code));
});
async function request(route, data) {
  const response = await fetch(`http://127.0.0.1:43179/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...data, assistant: { version: helper.version, protocol: 3 } }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(response.status, 200);
  return (await response.json()).result;
}
try {
  let ready;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null || !child.pid) throw Error(`Folio exited during startup: ${await closed}`);
    try { ready = await request('ping', {}); break; }
    catch (error) { if (attempt === 49) throw error; }
    await setTimeout(300);
  }
  assert.deepEqual(ready, { desktopVersion: version, protocol: 3 });
  const clip = { text: 'river', context: 'We crossed the river.', type: 'web', title: 'Sample', url: 'https://example.org/river' };
  const { meaning } = await request('meaning', clip);
  assert.ok(meaning);
  const capture = await request('capture', { ...clip, kind: '词汇', translation: meaning });
  assert.ok(capture.id);
  assert.equal((await request('probe', clip)).known, true);
  const bank = {...clip,text:'bank',context:'She opened an account at the bank.',url:'https://example.org/account'};
  const dictionary = await request('meaning',bank);
  assert.ok(dictionary.meaning.length <= 26);
  assert.ok(dictionary.senses.length >= 2);
  assert.match(dictionary.fullMeaning,/银行/);
  const {id} = await request('capture',{...bank,translation:'银行',kind:'词汇',smartMerge:true});
  const shore = {...bank,context:'She sat on the bank of the river.',url:'https://example.org/shore'};
  const ambiguous = await request('capture',{...shore,kind:'词汇',smartMerge:true,lookupMissing:true,deferMeaning:true});
  assert.equal(ambiguous.state,'choose');
  const second = {...bank,context:'The bank approved their loan.',url:'https://example.org/loan'};
  const input = {...second,translation:'银行',kind:'词汇',smartMerge:true,requestId:'folio-package-smoke'};
  const receipt = await request('capture',input);
  assert.equal(receipt.id,id);
  assert.equal(receipt.autoMerged,true);
  assert.deepEqual(await request('capture',input),receipt);
  const split = await request('capture-split',{...input,id,translation:'',attachedAt:receipt.attachedAt});
  assert.ok(split.targetId && split.targetId !== id);
  console.log(`Folio ${version}: paired, looked up ECDICT, saved, distinguished a broad entry, merged, retried and split its source.`);
} finally {
  child.kill();
  await closed;
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

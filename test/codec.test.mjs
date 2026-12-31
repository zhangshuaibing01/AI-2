import test from 'node:test';
import assert from 'node:assert/strict';
import { installSheetCodec } from '../src/codec.mjs';

const io = installSheetCodec();
const rows = async (data,name='报表.csv') => (await io.readFile(new File([data],name)))[0].rows;

test('quoted text preserves delimiters, line breaks, leading zeroes and empty rows', async () => {
  const input = '\uFEFFsku,note,quantity\r\n\r\n00123,"first,\r\nsecond ""quoted""",3\r\n00004,z,\r\n';
  assert.deepEqual(await rows(input), [['sku','note','quantity'],[''],['00123','first,\nsecond "quoted"','3'],['00004','z','']]);
  assert.deepEqual(await rows('sep=;\nASIN;qty\nABC;5'), [[],['ASIN','qty'],['ABC','5']]);
});
test('UTF-16 / GB18030 and tab-separated exports', async () => {
  const input = Buffer.from('\uFEFF款号\t销量\n001\t1,234','utf16le');
  assert.deepEqual(await rows(input,'报告.txt'), [['款号','销量'],['001','1,234']]);
  assert.deepEqual(await rows(input.swap16(),'报告.tsv'), [['款号','销量'],['001','1,234']]);
  assert.deepEqual(await rows(Buffer.from('d6d0cec42c303031','hex')), [['中文','001']]);
});
test('rejects unsupported, malformed, or oversized input', async () => {
  await assert.rejects(rows('test','old.xls'),/另存为/);
  await assert.rejects(rows('not an archive','old.xlsx'),/工作簿/);
  await assert.rejects(rows('a,b\n"broken'),/引号/);
  await assert.rejects(rows('a'.repeat(32768)),/长度/);
  await assert.rejects(rows(','.repeat(1024)),/拆分/);
  await assert.rejects(io.readFile({size:21*1024*1024}),/20 MB/);
});
test('XLSX separates formula-like text and numbers, supports blank tabs, stable safe names, and frozen headings', () => {
  assert.doesNotMatch(installSheetCodec.toString(), /<\/script/i);
  const book = io.buildXlsx([{name:'D/1',rows:[['a','b','c'],['=1+1','0009',5],['<f>1</f>','@value',0]]},{name:'D:1',rows:[]}]);
  const xml = new TextDecoder().decode(book);
  assert.equal(xml.slice(0,2),'PK');
  assert.match(xml,/sheet name="D-1"/);
  assert.match(xml,/sheet name="D-1-2"/);
  assert.match(xml,/state="frozen"/);
  assert.match(xml,/autoFilter ref="A1:C3"/);
  assert.match(xml,/<v>5<\/v>/);
  assert.match(xml,/<t xml:space="preserve">=1\+1<\/t>/);
  assert.match(xml,/&lt;f&gt;1&lt;\/f&gt;/);
  assert.doesNotMatch(xml,/<f[ >]/);
  assert.throws(()=>io.buildXlsx([{rows:[[Infinity]]}]),/无效数字/);
});

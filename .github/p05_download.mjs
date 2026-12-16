import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const files = JSON.parse(readFileSync(new URL('./p05_files.json', import.meta.url), 'utf8'));
let ok = 0;
for (const [path, url] of Object.entries(files)) {
  mkdirSync(dirname(path), { recursive: true });
  let success = false;
  let lastErr = '';
  for (let attempt = 1; attempt <= 5 && !success; attempt++) {
    try {
      execFileSync('curl', ['-fsSL', '-4', '--connect-timeout', '15', '--max-time', '90', '--retry', '4', '--retry-delay', '2', '--retry-all-errors', '-o', path, url], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
      success = true;
    } catch (e) {
      lastErr = e.stderr ? e.stderr.toString().slice(-300) : e.message;
      console.log('retry', attempt, path, lastErr);
    }
  }
  if (!success) throw new Error('Download failed ' + path + ': ' + lastErr);
  const buf = readFileSync(path);
  if (path.endsWith('.png')) {
    if (buf.length < 1000 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Bad PNG ' + path);
  } else {
    const text = buf.toString('utf8').trimStart();
    if (!text || /^<!doctype\s+html/i.test(text) || /^<html/i.test(text)) throw new Error('Unexpected text payload ' + path);
  }
  ok++;
  console.log('ok', path, buf.length);
}
console.log('Downloaded P05 files:', ok);
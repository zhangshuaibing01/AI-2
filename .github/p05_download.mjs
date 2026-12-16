import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const files = JSON.parse(readFileSync(new URL('./p05_files.json', import.meta.url), 'utf8'));
const entries = Object.entries(files);
let idx = 0;
let ok = 0;

async function worker() {
  while (idx < entries.length) {
    const [path, url] = entries[idx++];
    mkdirSync(dirname(path), { recursive: true });
    let success = false;
    let lastErr = '';
    for (let attempt = 1; attempt <= 4 && !success; attempt++) {
      try {
        await execFileAsync('curl', ['-fsSL', '-4', '--connect-timeout', '6', '--max-time', '25', '-o', path, url], { timeout: 30000, maxBuffer: 1024 * 1024 });
        success = true;
      } catch (e) {
        lastErr = e.stderr ? e.stderr.toString().slice(-240) : e.message;
        console.log('retry', attempt, path, lastErr.replace(/\n/g, ' '));
        await new Promise(r => setTimeout(r, 500));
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
}

const results = await Promise.allSettled(Array.from({ length: 5 }, () => worker()));
const failed = results.find(r => r.status === 'rejected');
if (failed) throw failed.reason;
console.log('Downloaded P05 files:', ok);
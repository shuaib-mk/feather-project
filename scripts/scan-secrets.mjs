import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
const pattern = /(?:gsk_[A-Za-z0-9]{40,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;
let treeHits = 0;
for (const file of git('ls-files', '--cached', '--others', '--exclude-standard').trim().split('\n')) {
  try { if (pattern.test(readFileSync(file, 'utf8'))) { console.log('TREE MATCH:', file); treeHits++; } } catch {}
}
const objects = git('rev-list', '--objects', '--all').trim().split('\n');
let historyHits = 0;
for (const item of objects) {
  const space = item.indexOf(' ');
  if (space < 0) continue;
  const hash = item.slice(0, space);
  try {
    if (git('cat-file', '-t', hash).trim() !== 'blob') continue;
    if (pattern.test(git('cat-file', 'blob', hash))) {
      console.log('HISTORY MATCH:', hash, item.slice(space + 1)); historyHits++;
    }
  } catch {}
}
console.log(JSON.stringify({ treeHits, historyHits, reachableObjects: objects.length }));
if (treeHits || historyHits) process.exitCode = 1;

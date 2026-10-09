import {describe, expect, it} from 'vitest';
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, copyFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const first = 'Synthetic-migrator-only-@%';
const second = 'Synthetic-app-only-@%';
async function run(root: string, passwords: string[]) {
  const child = spawn(process.execPath, [join(root, 'scripts/setup.cjs')], {stdio: ['pipe', 'pipe', 'pipe']});
  const labels = ['PostgreSQL manzili [localhost]:', 'PostgreSQL porti [5432]:', 'maktabcrm_migrator paroli:', 'maktabcrm_app paroli:'];
  const answers = ['', '', ...passwords];
  let output = '', index = 0;
  return new Promise<{status: number|null; output: string}>( (resolve, reject) => {
    const timer = setTimeout(() => {child.kill(); reject(new Error('Setup prompt timed out'));}, 5000);
    child.stdout.on('data', chunk => {output += chunk; while (index < labels.length && output.includes(labels[index])) child.stdin.write(answers[index++] + '\n');});
    child.stderr.on('data', chunk => {output += chunk;});
    child.on('error', error => {clearTimeout(timer); reject(error);});
    child.on('close', status => {clearTimeout(timer); resolve({status, output});});
  });
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'maktabcrm-setup-test-'));
  mkdirSync(join(root, 'scripts'));
  for (const name of ['setup.cjs', 'prompts.cjs']) copyFileSync(join('scripts', name), join(root, 'scripts', name));
  return root;
}
describe('local setup prompts and secret protection', () => {
  it('shows all questions, hides both passwords and preserves existing configuration', async () => {
    const root = fixture();
    try {
      const result = await run(root, [first, second]);
      expect(result.status).toBe(0);
      expect(result.output).toContain('PostgreSQL manzili [localhost]:');
      expect(result.output).toContain('PostgreSQL porti [5432]:');
      expect(result.output).not.toContain(first); expect(result.output).not.toContain(second);
      const file = readFileSync(join(root, '.env'));
      const values = Object.fromEntries(file.toString().trim().split('\n').map(line => {const at = line.indexOf('='); return [line.slice(0, at), JSON.parse(line.slice(at+1))];}));
      expect(decodeURIComponent(new URL(values.DATABASE_URL).password)).toBe(second);
      expect(decodeURIComponent(new URL(values.MIGRATION_DATABASE_URL).password)).toBe(first);
      expect((await run(root, [])).status).toBe(0);
      expect(readFileSync(join(root, '.env')).equals(file)).toBe(true);
    } finally {rmSync(root, {recursive: true});}
  });
  it.each([['', second, 'maktabcrm_migrator paroli bo‘sh'], [first, '', 'maktabcrm_app paroli bo‘sh'], [first, first, 'paroli bir xil']])('explains rejected input without printing passwords', async (migrator, app, message) => {
    const root = fixture();
    try {
      const result = await run(root, [migrator, app]);
      expect(result.status).toBe(1); expect(result.output).toContain(message);
      expect(result.output).not.toContain(first); expect(result.output).not.toContain(second);
      expect(existsSync(join(root, '.env'))).toBe(false);
    } finally {rmSync(root, {recursive: true});}
  });
});

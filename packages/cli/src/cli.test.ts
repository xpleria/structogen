import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from './index.js';

describe('CLI', () => {
  it('initializes a project without overwriting it', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cli-'));
    let output = '';
    const io = { cwd, stdout: { write: (s: string) => { output += s; } }, stderr: { write: (s: string) => { output += s; } } };
    expect(await run(['init'], io)).toBe(0);
    expect(fs.existsSync(path.join(cwd, 'schemas/example.schema.json'))).toBe(true);
    expect(await run(['init'], io)).toBe(1);
    expect(output).toContain('structogen.json');
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const tmpDir = (name = 'bench') => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
export const rm = d => fs.rmSync(d, { recursive: true, force: true });

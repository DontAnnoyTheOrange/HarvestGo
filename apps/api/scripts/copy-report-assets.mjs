import { cpSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(apiRoot, 'dist/reports/assets');

mkdirSync(target, { recursive: true });
cpSync(resolve(apiRoot, 'src/reports/assets'), target, { recursive: true });

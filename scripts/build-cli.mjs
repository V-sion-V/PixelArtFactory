import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist/cli', { recursive: true });

await build({
  entryPoints: ['src/cli/index.ts'],
  outfile: 'dist/cli/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  packages: 'external',
  sourcemap: true,
});

console.log('Built CLI -> dist/cli/index.js');

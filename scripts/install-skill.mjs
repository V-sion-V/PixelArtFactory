import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const thisDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(thisDir, '..');
const repoRootPosix = repoRoot.replace(/\\/g, '/');
const srcSkillDir = path.join(repoRoot, 'skills', 'pixel-art-factory');
const dstSkillDir = path.join(os.homedir(), '.gemini', 'config', 'skills', 'pixel-art-factory');

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.name.endsWith('.md')) {
      // Rewrite fallback repo path to match the current computer's actual install location
      const content = fs
        .readFileSync(s, 'utf-8')
        .replaceAll('E:/VibeProjects/PixelArtFactory', repoRootPosix)
        .replaceAll('E:\\VibeProjects\\PixelArtFactory', repoRoot);
      fs.writeFileSync(d, content, 'utf-8');
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

if (!fs.existsSync(srcSkillDir)) {
  console.error(`Source skill directory not found: ${srcSkillDir}`);
  process.exit(1);
}

copyDirRecursive(srcSkillDir, dstSkillDir);
console.log(`Installed global Antigravity skill -> ${dstSkillDir} (repo: ${repoRoot})`);

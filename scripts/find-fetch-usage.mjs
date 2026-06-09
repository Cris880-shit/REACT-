#!/usr/bin/env node
/**
 * 扫描项目中直接调用 fetch 或 axios 的文件（排除 apiClient 自身与 node_modules）
 * 用法: node scripts/find-fetch-usage.mjs
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['src'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const IGNORE_FILES = new Set(['src/utils/apiClient.ts']);

const PATTERNS = [
  { name: 'fetch', regex: /\bfetch\s*\(/g },
  { name: 'axios', regex: /from\s+['"]axios['"]|require\(\s*['"]axios['"]\s*\)/g },
];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      files.push(...(await walk(fullPath)));
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

async function scanFile(filePath) {
  const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
  if (IGNORE_FILES.has(rel)) return null;

  const content = await readFile(filePath, 'utf8');
  const lines = content.split('\n');
  const hits = [];

  for (const { name, regex } of PATTERNS) {
    for (let i = 0; i < lines.length; i++) {
      if (regex.test(lines[i])) {
        hits.push({ type: name, line: i + 1, text: lines[i].trim() });
      }
      regex.lastIndex = 0;
    }
  }

  return hits.length ? { file: rel, hits } : null;
}

async function main() {
  const allFiles = [];
  for (const dir of SCAN_DIRS) {
    allFiles.push(...(await walk(path.join(ROOT, dir))));
  }

  const results = (await Promise.all(allFiles.map(scanFile))).filter(Boolean);
  if (!results.length) {
    console.log('✅ 未发现直接调用 fetch 或 axios 的组件文件。');
    return;
  }

  console.log(`发现 ${results.length} 个文件仍直接使用 fetch/axios:\n`);
  for (const { file, hits } of results) {
    console.log(`📄 ${file}`);
    for (const hit of hits) {
      console.log(`   L${hit.line} [${hit.type}] ${hit.text}`);
    }
    console.log('');
  }
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

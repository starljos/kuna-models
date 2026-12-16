// Pull a GLB from a kuna-3d commit into docs/models/<id>/model.glb, validate it, record it in docs/models.json.
//   node tools/pull-model.mjs --id <id> --path <path inside kuna-3d> --commit <hash> --title "<title>"
//        [--source-name .. --author .. --source-url .. --licence .. --licence-url .. --notes .. --repo <kuna-3d dir>]
// Source fields are optional on a re-pull (the existing entry is kept). A new entry needs them all.
// Uses `git show <commit>:<path>`: the committed bytes, never the working tree.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { glbJson, countTriangles, clipNames } from './glb.mjs';
import { validateFile } from './validate.mjs';
import { root, readModels, upsert } from './models.mjs';

const { values: a } = parseArgs({ options: {
  id: { type: 'string' }, path: { type: 'string' }, commit: { type: 'string' }, title: { type: 'string' },
  'source-name': { type: 'string' }, author: { type: 'string' }, 'source-url': { type: 'string' },
  licence: { type: 'string' }, 'licence-url': { type: 'string' }, notes: { type: 'string' },
  repo: { type: 'string', default: 'C:/Projects/kuna-3d' }, hidden: { type: 'boolean', default: false },
} });
const die = m => { console.error('pull-model: ' + m); process.exit(1); };

if (!a.id || !/^[a-z0-9][a-z0-9-]*$/.test(a.id)) die('--id required, lowercase letters, digits, dashes');
if (!a.path || !a.commit) die('--path and --commit are required (a pinned commit, not a branch)');
if (!/^[0-9a-f]{7,40}$/.test(a.commit)) die('--commit must be a commit hash');
const existing = readModels().models.find(m => m.id === a.id);
const need = { title: a.title || existing?.title, 'source-name': a['source-name'] || existing?.source?.name,
  author: a.author || existing?.source?.author, 'source-url': a['source-url'] || existing?.source?.url,
  licence: a.licence || existing?.licence?.name };
for (const [k, v] of Object.entries(need)) if (!v) die(`--${k} is required for a new model`);

const full = execFileSync('git', ['-C', a.repo, 'rev-parse', '--verify', a.commit + '^{commit}']).toString().trim();
const bytes = execFileSync('git', ['-C', a.repo, 'show', `${full}:${a.path}`], { maxBuffer: 1 << 30 });

const dir = path.join(root, 'docs', 'models', a.id);
const out = path.join(dir, 'model.glb');
fs.mkdirSync(dir, { recursive: true });
const tmp = out + '.tmp';
fs.writeFileSync(tmp, bytes);
try {
  const issues = await validateFile(tmp);
  if (issues.numErrors) {
    issues.messages.filter(m => m.severity === 0).slice(0, 8).forEach(m => console.error(`  ${m.code} ${m.pointer || ''} ${m.message}`));
    die(`validator found ${issues.numErrors} error(s); nothing written`);
  }
  console.log(`validator: 0 errors, ${issues.numWarnings} warnings`);
  fs.renameSync(tmp, out);
} finally { fs.rmSync(tmp, { force: true }); }

const json = glbJson(bytes);
const entry = upsert(a.id, {
  title: need.title, glb: `models/${a.id}/model.glb`, tris: countTriangles(json), sizeBytes: bytes.length,
  source: { name: need['source-name'], author: need.author, url: need['source-url'], repo: 'starljos/kuna-3d', path: a.path, commit: full },
  licence: { name: need.licence, ...(a['licence-url'] ? { url: a['licence-url'] } : {}) },
  ...(a.notes ? { notes: a.notes } : {}), ...(a.hidden ? { hidden: true } : {}),
});
console.log(`${a.id}: ${entry.tris} tris, ${(bytes.length / 1048576).toFixed(2)} MB, clips in file: ${clipNames(json).join(', ') || '(none)'}`);

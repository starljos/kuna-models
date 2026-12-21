// Khronos glTF validator on every GLB under docs/ (the published models). Exit 1 on any error.
import validator from 'gltf-validator';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function validateFile(file) {
  const r = await validator.validateBytes(new Uint8Array(fs.readFileSync(file)), { uri: path.basename(file) });
  return r.issues;
}

function* glbs(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* glbs(p);
    else if (e.name.endsWith('.glb')) yield p;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs');
  let bad = 0, n = 0;
  for (const f of glbs(docs)) {
    const { numErrors, numWarnings, messages } = await validateFile(f);
    bad += numErrors; n++;
    console.log(`${path.relative(docs, f)}: ${numErrors} errors, ${numWarnings} warnings`,
      messages.slice(0, 4).map(m => `${m.code} ${m.pointer || ''}`).join('; '));
  }
  if (!n) { console.error('no GLBs found under docs/'); process.exit(1); }
  process.exit(bad ? 1 : 0);
}

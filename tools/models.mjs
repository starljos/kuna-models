// docs/models.json read/write helpers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const modelsFile = path.join(root, 'docs', 'models.json');

export function readModels() {
  return fs.existsSync(modelsFile) ? JSON.parse(fs.readFileSync(modelsFile, 'utf8')) : { models: [] };
}
// Merge `fields` into the entry with this id (create it if missing), keep the order stable.
export function upsert(id, fields) {
  const data = readModels();
  const i = data.models.findIndex(m => m.id === id);
  if (i < 0) data.models.push({ id, ...fields });
  else data.models[i] = { ...data.models[i], ...fields, source: { ...data.models[i].source, ...fields.source }, licence: { ...data.models[i].licence, ...fields.licence } };
  fs.writeFileSync(modelsFile, JSON.stringify(data, null, 2) + '\n');
  return data.models.find(m => m.id === id);
}

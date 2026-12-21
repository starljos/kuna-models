// Throwaway animated test GLBs (cubes) with different clip names, to prove the page reads clips from the file.
// Output (gitignored, never served by the site): test/fixtures/models/test-a/model.glb (clips spin, bob),
// test-b/model.glb (wave, jump, idle) and test/fixtures/models.json. tools/check-pages.mjs runs this itself.
import { Document, NodeIO } from '@gltf-transform/core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { glbJson, countTriangles } from './glb.mjs';

export const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../test/fixtures');

function cube(doc, buffer, size, rgb) {
  const h = size / 2;
  const faces = [ // normal, then 4 corners (counter-clockwise seen from outside)
    [[0, 0, 1], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]],
    [[0, 0, -1], [h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]],
    [[1, 0, 0], [h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]],
    [[-1, 0, 0], [-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]],
    [[0, 1, 0], [-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]],
    [[0, -1, 0], [-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]],
  ];
  const pos = [], nor = [], idx = [];
  faces.forEach(([n, ...c], f) => {
    c.forEach(v => { pos.push(...v); nor.push(...n); });
    idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  const acc = (t, a, arr) => doc.createAccessor().setType(t).setArray(arr).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', 0, new Float32Array(pos)))
    .setAttribute('NORMAL', acc('VEC3', 0, new Float32Array(nor)))
    .setIndices(acc('SCALAR', 0, new Uint16Array(idx)))
    .setMaterial(doc.createMaterial().setBaseColorFactor([...rgb, 1]).setMetallicFactor(0).setRoughnessFactor(0.6));
  return doc.createMesh().addPrimitive(prim);
}

// clip kinds: each returns { path, times, values, type }
const clipKinds = {
  spin: () => ({ path: 'rotation', times: [0, 1, 2, 3, 4], type: 'VEC4',
    values: [0, 0, 0, 1, 0, 0.7071, 0, 0.7071, 0, 1, 0, 0, 0, 0.7071, 0, -0.7071, 0, 0, 0, 1] }),
  bob: () => ({ path: 'translation', times: [0, 0.5, 1], type: 'VEC3', values: [0, 0, 0, 0, 0.4, 0, 0, 0, 0] }),
  wave: () => ({ path: 'rotation', times: [0, 0.5, 1, 1.5, 2], type: 'VEC4',
    values: [0, 0, 0, 1, 0, 0, 0.259, 0.966, 0, 0, 0, 1, 0, 0, -0.259, 0.966, 0, 0, 0, 1] }),
  jump: () => ({ path: 'translation', times: [0, 0.4, 0.8, 1.2], type: 'VEC3', values: [0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0, 0, 0] }),
  idle: () => ({ path: 'scale', times: [0, 1.5, 3], type: 'VEC3', values: [1, 1, 1, 1.05, 0.95, 1.05, 1, 1, 1] }),
};

function build(id, color, clips) {
  const doc = new Document();
  doc.getRoot().getAsset().generator = 'kuna-models make-test-glbs';
  const buffer = doc.createBuffer();
  const node = doc.createNode(id).setMesh(cube(doc, buffer, 1, color)).setTranslation([0, 0.5, 0]);
  doc.createScene('scene').addChild(node);
  for (const name of clips) {
    const c = clipKinds[name]();
    const anim = doc.createAnimation(name);
    const sampler = doc.createAnimationSampler()
      .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(c.times)).setBuffer(buffer))
      .setOutput(doc.createAccessor().setType(c.type).setArray(new Float32Array(c.values)).setBuffer(buffer))
      .setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(c.path).setSampler(sampler));
  }
  return doc;
}

const io = new NodeIO();
const models = [];
for (const [id, title, color, clips] of [
  ['test-a', 'Test cube A', [0.9, 0.3, 0.2], ['spin', 'bob']],
  ['test-b', 'Test cube B', [0.2, 0.5, 0.9], ['wave', 'jump', 'idle']],
]) {
  const glb = `models/${id}/model.glb`, file = path.join(fixtures, glb);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await io.write(file, build(id, color, clips));
  const bytes = fs.readFileSync(file);
  models.push({ id, title, glb, tris: countTriangles(glbJson(bytes)), sizeBytes: bytes.length,
    source: { name: 'Generated test cube', author: 'kuna-models tools/make-test-glbs.mjs', url: 'https://github.com/starljos/kuna-models' },
    licence: { name: 'CC0 (test file, not a real model)' }, notes: 'Throwaway test model.' });
  console.log('wrote', file, clips.join(','));
}
fs.writeFileSync(path.join(fixtures, 'models.json'), JSON.stringify({ models }, null, 2) + '\n');

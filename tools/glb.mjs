// Shared helpers: read a GLB's JSON chunk and count rendered triangles (no extension support needed).
export function glbJson(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (bad magic)');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('first chunk is not JSON');
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

export function countTriangles(json) {
  const meshTris = (json.meshes || []).map(m => (m.primitives || []).reduce((sum, p) => {
    const mode = p.mode ?? 4;
    const n = p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count;
    if (mode === 4) return sum + Math.floor(n / 3);
    if (mode === 5 || mode === 6) return sum + Math.max(0, n - 2);
    return sum; // points and lines are not triangles
  }, 0));
  const nodes = json.nodes || [];
  const seen = new Set();
  let total = 0;
  const visit = i => {
    if (seen.has(i)) return; // guard against cyclic files
    seen.add(i);
    const n = nodes[i];
    if (n.mesh !== undefined) total += meshTris[n.mesh]; // an instanced mesh counts once per node
    (n.children || []).forEach(visit);
    seen.delete(i);
  };
  const scene = (json.scenes || [])[json.scene ?? 0];
  (scene ? scene.nodes : []).forEach(visit);
  return total;
}

export function clipNames(json) { return (json.animations || []).map((a, i) => a.name || `animation_${i}`); }

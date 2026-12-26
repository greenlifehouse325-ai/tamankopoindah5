import { readFileSync } from 'node:fs';

const local = JSON.parse(readFileSync(new URL('./src/data/walkable.json', import.meta.url), 'utf8'));

// The baked geometry fixes each floor's coordinate system. Do not combine a
// different grid scale or a replacement mesh with the bundled WebGL scene.
function compatibleGrid(grid, floor) {
  if (!grid || grid.grid_width !== floor.width || grid.grid_height !== floor.height ||
      grid.depth_m !== floor.depth || grid.cells_per_metre !== 40 ||
      !Array.isArray(grid.rle_rows) || !Array.isArray(grid.walls) || grid.walls.length > 512) return false;
  let height = 0;
  for (const row of grid.rle_rows) {
    if (!Array.isArray(row) || row.length % 2 !== 1 || !row.every(Number.isInteger) || row[0] <= 0) return false;
    height += row[0];
    for (let i = 1; i < row.length; i += 2) {
      if (row[i] < 0 || row[i] >= row[i+1] || row[i+1] > floor.width || (i > 1 && row[i] < row[i-1])) return false;
    }
  }
  return height === floor.height && grid.walls.every(rect =>
    Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite));
}

export async function tourSnapshot(origin) {
  const grids = { ...local };
  const rooms = {};
  if (!origin) return { grids, rooms };
  const signal = AbortSignal.timeout(3000);
  const base = origin.replace(/\/$/, '') + '/api/v1/models3d';
  // The public endpoint filters unpublished records. The build only requests
  // known floor IDs, never a URL supplied by a content editor.
  try {
    const response = await fetch(base, {signal});
    if (!response.ok) throw new Error();
    const available = new Set((await response.json()).map(item => item.slug));
    await Promise.all(Object.entries(local).map(async ([key, floor]) => {
      if (!available.has(key)) return;
      try {
        const res = await fetch(base+'/'+key, { signal });
        if (!res.ok) throw new Error();
        const {model, rooms:spots, walkable} = await res.json();
        if (model.slug !== key || !model.is_published || model.cluster_slug !== 'gardenville' ||
            model.format !== 'tki_bin_v1' || model.mesh_asset_id || model.packed_mesh_asset_id ||
            !compatibleGrid(walkable, floor)) throw new Error();
        if (!Array.isArray(spots) || !spots.length || spots.length > 64) throw new Error();
        const next = spots.sort((a,b) => a.sort_order-b.sort_order).map(spot => {
          const pose = [spot.pose_x,spot.pose_y,spot.target_x,spot.target_y,spot.pitch];
          if (typeof spot.label !== 'string' || !spot.label.trim() || !pose.every(Number.isFinite) ||
              Math.abs(spot.pose_x) > floor.width/80 || Math.abs(spot.pose_y) > floor.depth/2 ||
              Math.abs(spot.pitch) > Math.PI/2) throw new Error();
          return {label:spot.label,pose};
        });
        rooms[key] = next;
        grids[key] = {...floor, rows:walkable.rle_rows, walls:walkable.walls};
      } catch {
        console.warn('[3D] Denah dan kamera lokal dipakai untuk '+key);
      }
    }));
  } catch {
    console.warn('[3D] API tidak tersedia. Menggunakan denah dan kamera lokal.');
  }
  return { grids, rooms };
}

// One read-only build snapshot. Camera poses stay in the static HTML, and
// walkability grids ship only in the dynamically imported tour chunk.
export function tourData() {
  const modules = new Map([['virtual:tki-grids','grids'],['virtual:tki-rooms','rooms']]);
  let snapshot;
  return {
    name:'tki-tour-data',
    resolveId(id) { if (modules.has(id)) return '\0'+id; },
    async load(id) {
      if (!id.startsWith('\0virtual:tki-')) return;
      const key = modules.get(id.slice(1));
      if (!key) return;
      snapshot ??= tourSnapshot(process.env.API_URL ?? process.env.PUBLIC_API_URL);
      return 'export default '+JSON.stringify((await snapshot)[key]);
    }
  };
}

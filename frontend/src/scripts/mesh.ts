const limit = 32 * 1024 * 1024;

// Both CDN variants use the same little-endian TKI mesh layout. Reject an
// incomplete packed response before passing it to WebGL so raw retry works.
export async function readMesh(response: Response, compressed: boolean, street: boolean) {
  if (!response.body) throw new Error('Data model kosong');
  if (!compressed && Number(response.headers.get('content-length')) > limit) {
    await response.body.cancel();
    throw new Error('Ukuran model melebihi batas');
  }
  const stream = compressed ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error('Ukuran model melebihi batas');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total < 12) throw new Error('Header mesh 3D tidak lengkap');
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk,offset);
    offset += chunk.byteLength;
  }
  const [vertices,solid,glass] = new Uint32Array(bytes.buffer,0,3);
  const start = 12 + vertices * 14;
  const tail = total - start - (solid + glass) * 2;
  if (!vertices || vertices > 65535 || !solid || solid % 3 || glass % 3 ||
      (street ? tail !== 0 : tail <= 0 || tail % 6 !== 0)) {
    throw new Error('Format model 3D tidak sesuai');
  }
  const indices = new Uint16Array(bytes.buffer,start,solid+glass);
  for (let i=0; i<indices.length; i++) {
    if (indices[i] >= vertices) throw new Error('Indeks model di luar batas');
  }
  return bytes.buffer;
}

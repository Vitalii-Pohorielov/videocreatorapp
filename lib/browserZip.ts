type BrowserZipEntry = { name: string; blob: Blob };

const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[index] = value >>> 0;
}

async function getCrc32(blob: Blob) {
  let crc = 0xffffffff;
  const reader = blob.stream().getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const byte of value) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
  } finally {
    reader.releaseLock();
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function write16(target: Uint8Array, offset: number, value: number) {
  new DataView(target.buffer).setUint16(offset, value, true);
}

function write32(target: Uint8Array, offset: number, value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw new Error("The ZIP archive exceeds the supported 4 GB limit.");
  new DataView(target.buffer).setUint32(offset, value, true);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

export async function createBrowserZip(entries: BrowserZipEntry[]) {
  if (entries.length > 0xffff) throw new Error("The ZIP archive has too many files.");
  const encoder = new TextEncoder();
  const localParts: BlobPart[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const size = entry.blob.size;
    if (name.length > 0xffff || size > 0xffffffff) throw new Error("A video is too large for this ZIP archive.");
    const crc = await getCrc32(entry.blob);
    const local = new Uint8Array(30);
    write32(local, 0, 0x04034b50);
    write16(local, 4, 20);
    write16(local, 6, 0x0800);
    write16(local, 8, 0);
    write32(local, 14, crc);
    write32(local, 18, size);
    write32(local, 22, size);
    write16(local, 26, name.length);
    localParts.push(toArrayBuffer(local), toArrayBuffer(name), entry.blob);

    const central = new Uint8Array(46);
    write32(central, 0, 0x02014b50);
    write16(central, 4, 20);
    write16(central, 6, 20);
    write16(central, 8, 0x0800);
    write16(central, 10, 0);
    write32(central, 16, crc);
    write32(central, 20, size);
    write32(central, 24, size);
    write16(central, 28, name.length);
    write32(central, 42, offset);
    centralParts.push(central, name);
    offset += local.length + name.length + size;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  if (offset + centralSize > 0xffffffff) throw new Error("The ZIP archive exceeds the supported 4 GB limit.");
  const end = new Uint8Array(22);
  write32(end, 0, 0x06054b50);
  write16(end, 8, entries.length);
  write16(end, 10, entries.length);
  write32(end, 12, centralSize);
  write32(end, 16, offset);
  return new Blob([...localParts, ...centralParts.map(toArrayBuffer), toArrayBuffer(end)], { type: "application/zip" });
}

/**
 * Pure Web Streams Streaming ZIP builder (PKZIP Store mode 0 + Data Descriptor).
 * Không nén lại ảnh JPEG nên tiêu thụ CPU gần như bằng 0 và không đệm toàn bộ file
 * trong RAM Worker (tránh giới hạn 128 MB của Cloudflare Workers).
 */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function updateCrc32(crc: number, chunk: Uint8Array): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < chunk.length; i++) {
    c = CRC32_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export interface ZipStreamSource {
  filename: string;
  openStream: () => Promise<ReadableStream<Uint8Array> | null>;
}

interface CentralDirEntry {
  nameBytes: Uint8Array;
  crc32: number;
  size: number;
  localHeaderOffset: number;
  dosTime: number;
  dosDate: number;
}

const textEncoder = new TextEncoder();

function buildLocalFileHeader(
  nameBytes: Uint8Array,
  dosTime: number,
  dosDate: number
): Uint8Array {
  const buf = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x04034b50, true); // Local file header signature
  view.setUint16(4, 20, true); // Version needed: 2.0
  view.setUint16(6, 0x0808, true); // Bit 3 (Data Descriptor) + Bit 11 (UTF-8)
  view.setUint16(8, 0, true); // Compression method: 0 (STORE)
  view.setUint16(10, dosTime, true);
  view.setUint16(12, dosDate, true);
  view.setUint32(14, 0, true); // CRC-32 in Data Descriptor
  view.setUint32(18, 0, true); // Compressed size in Data Descriptor
  view.setUint32(22, 0, true); // Uncompressed size in Data Descriptor
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true); // Extra field length
  buf.set(nameBytes, 30);
  return buf;
}

function buildDataDescriptor(crc32: number, size: number): Uint8Array {
  const buf = new Uint8Array(16);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x08074b50, true); // Data descriptor signature
  view.setUint32(4, crc32 >>> 0, true);
  view.setUint32(8, size >>> 0, true);
  view.setUint32(12, size >>> 0, true);
  return buf;
}

function buildCentralDirHeader(entry: CentralDirEntry): Uint8Array {
  const buf = new Uint8Array(46 + entry.nameBytes.length);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x02014b50, true); // Central directory signature
  view.setUint16(4, 20, true); // Version made by
  view.setUint16(6, 20, true); // Version needed
  view.setUint16(8, 0x0808, true); // General purpose flags
  view.setUint16(10, 0, true); // Method: STORE
  view.setUint16(12, entry.dosTime, true);
  view.setUint16(14, entry.dosDate, true);
  view.setUint32(16, entry.crc32 >>> 0, true);
  view.setUint32(20, entry.size >>> 0, true);
  view.setUint32(24, entry.size >>> 0, true);
  view.setUint16(28, entry.nameBytes.length, true);
  view.setUint16(30, 0, true); // Extra field len
  view.setUint16(32, 0, true); // File comment len
  view.setUint16(34, 0, true); // Disk number start
  view.setUint16(36, 0, true); // Internal attrs
  view.setUint32(38, 0, true); // External attrs
  view.setUint32(42, entry.localHeaderOffset >>> 0, true);
  buf.set(entry.nameBytes, 46);
  return buf;
}

function buildEndOfCentralDir(
  entryCount: number,
  centralDirSize: number,
  centralDirOffset: number
): Uint8Array {
  const buf = new Uint8Array(22);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x06054b50, true); // EOCD signature
  view.setUint16(4, 0, true); // Disk number
  view.setUint16(6, 0, true); // Disk with CD
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, centralDirSize >>> 0, true);
  view.setUint32(16, centralDirOffset >>> 0, true);
  view.setUint16(20, 0, true); // Comment length
  return buf;
}

export function createStreamingZip(sources: ZipStreamSource[]): ReadableStream<Uint8Array> {
  const { dosTime, dosDate } = toDosDateTime(new Date());

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const entries: CentralDirEntry[] = [];
      let offset = 0;

      try {
        for (const source of sources) {
          const fileStream = await source.openStream().catch(() => null);
          if (!fileStream) continue;

          const nameBytes = textEncoder.encode(source.filename);
          const localHeaderOffset = offset;
          const localHeader = buildLocalFileHeader(nameBytes, dosTime, dosDate);
          controller.enqueue(localHeader);
          offset += localHeader.byteLength;

          let crc = 0;
          let size = 0;
          const reader = fileStream.getReader();

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value && value.byteLength > 0) {
                crc = updateCrc32(crc, value);
                size += value.byteLength;
                controller.enqueue(value);
                offset += value.byteLength;
              }
            }
          } finally {
            reader.releaseLock();
          }

          const descriptor = buildDataDescriptor(crc, size);
          controller.enqueue(descriptor);
          offset += descriptor.byteLength;

          entries.push({
            nameBytes,
            crc32: crc,
            size,
            localHeaderOffset,
            dosTime,
            dosDate,
          });
        }

        const centralDirOffset = offset;
        let centralDirSize = 0;

        for (const entry of entries) {
          const cdHeader = buildCentralDirHeader(entry);
          controller.enqueue(cdHeader);
          centralDirSize += cdHeader.byteLength;
        }

        const eocd = buildEndOfCentralDir(entries.length, centralDirSize, centralDirOffset);
        controller.enqueue(eocd);
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
}

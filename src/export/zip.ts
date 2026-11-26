import { crc32 } from './png';

/**
 * A minimal ZIP writer that stores files without compressing them again (PNG frames are already
 * compressed). Data is kept as Blobs, which the browser may hold on disk, so long sequences fit.
 * Limits: 65,535 files and 4 GB in total (no ZIP64).
 */
export class ZipWriter {
  private parts: BlobPart[] = [];
  private central: Uint8Array[] = [];
  private offset = 0;
  private count = 0;
  private readonly stamp = dosStamp(new Date());

  async add(name: string, data: Blob | Uint8Array) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
    if (this.count >= 0xffff) throw new Error('A ZIP file can hold at most 65,535 files. Export fewer frames.');
    if (this.offset + bytes.length + 30 + name.length > 0xfffffff0) throw new Error('The frames add up to more than 4 GB. Use a smaller size or fewer frames.');
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32([bytes]);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, this.stamp.time, true);
    lv.setUint16(12, this.stamp.date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, bytes.length, true);
    lv.setUint32(22, bytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const entry = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // made by
    cv.setUint16(6, 20, true); // needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, this.stamp.time, true);
    cv.setUint16(14, this.stamp.date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, bytes.length, true);
    cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, this.offset, true);
    entry.set(nameBytes, 46);

    this.parts.push(local as BlobPart, (data instanceof Blob ? data : bytes) as BlobPart);
    this.central.push(entry);
    this.offset += local.length + bytes.length;
    this.count++;
  }

  finish(): Blob {
    const size = this.central.reduce((n, e) => n + e.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, this.count, true);
    ev.setUint16(10, this.count, true);
    ev.setUint32(12, size, true);
    ev.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...(this.central as BlobPart[]), end as BlobPart], { type: 'application/zip' });
  }
}

function dosStamp(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

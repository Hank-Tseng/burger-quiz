// 把多個檔案打包成一個 ZIP（照片本來就壓縮過，直接存放不再壓縮）
const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// files: [{ name, blob, at }]
export async function makeZip(files, onStep = () => {}) {
  const parts = [];
  const central = [];
  let pos = 0;
  for (const [i, f] of files.entries()) {
    const name = new TextEncoder().encode(f.name);
    const crc = crc32(new Uint8Array(await f.blob.arrayBuffer()));
    const d = new Date(f.at || Date.now());
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const head = (sig, extra) => {
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30));
      let o = 0;
      const u16 = (x) => { v.setUint16(o, x, true); o += 2; };
      const u32 = (x) => { v.setUint32(o, x, true); o += 4; };
      u32(sig);
      if (extra) u16(20);
      u16(20); u16(0x0800); u16(0); u16(time); u16(date); // 0x0800：檔名是 UTF-8，中文不會變亂碼
      u32(crc); u32(f.blob.size); u32(f.blob.size); u16(name.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(pos); }
      return v.buffer;
    };
    central.push(head(0x02014b50, true), name);
    parts.push(head(0x04034b50, false), name, f.blob);
    pos += 30 + name.length + f.blob.size;
    onStep(i + 1, files.length);
  }
  const size = central.reduce((n, x) => n + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, pos, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

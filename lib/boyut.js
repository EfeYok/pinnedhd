// Dosyanın ilk baytlarından türü ve gerçek piksel boyutunu okur.
export function gorselBoyutu(b) {
  if (b.length < 30) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const yazi = (i, n) => String.fromCharCode(...b.subarray(i, i + n));

  if (v.getUint32(0) === 0x89504e47) return { tur: 'png', w: v.getUint32(16), h: v.getUint32(20) };
  if (yazi(0, 4) === 'GIF8') return { tur: 'gif', w: v.getUint16(6, true), h: v.getUint16(8, true) };

  if (yazi(0, 4) === 'RIFF' && yazi(8, 4) === 'WEBP') {
    const bicim = yazi(12, 4);
    if (bicim === 'VP8X') {
      const u24 = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
      return { tur: 'webp', w: u24(24) + 1, h: u24(27) + 1 };
    }
    if (bicim === 'VP8L') {
      const bit = v.getUint32(21, true);
      return { tur: 'webp', w: (bit & 0x3fff) + 1, h: ((bit >>> 14) & 0x3fff) + 1 };
    }
    return { tur: 'webp', w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
  }

  if (v.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return { tur: 'jpg', w: 0, h: 0 };
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      // SOF0-SOF15; C4 (DHT), C8 (JPG) ve CC (DAC) boyut taşımaz.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { tur: 'jpg', w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      }
      i += 2 + v.getUint16(i + 2);
    }
    return { tur: 'jpg', w: 0, h: 0 }; // boyut okunan parçanın ötesinde
  }
  return null;
}

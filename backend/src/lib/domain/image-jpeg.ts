import crypto from "node:crypto";

/**
 * Validasi file bukti S-03 & penghapusan metadata EXIF JPEG secara murni TypeScript:
 * 1. Memeriksa magic bytes JPEG (FF D8 FF), bukan sekadar ekstensi file.
 * 2. Memeriksa batas ukuran <= 2 MB dan gambar tidak kosong/rusak (SOF, SOS, EOI).
 * 3. Memeriksa dimensi wajar (minimal 320 x 320 px agar wajah/konteks terbaca).
 * 4. Membuang segmen APP1..APP15 (EXIF GPS, kamera, XMP) dan COM sebelum diunggah.
 * 5. Validasi PDF lampiran Izin/Sakit (%PDF- magic bytes, <= 2 MB).
 */

export const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_JPEG_WIDTH_PX = 320;
export const MIN_JPEG_HEIGHT_PX = 320;

export interface SanitizedJpegResult {
  buffer: Buffer;
  width: number;
  height: number;
  sha256: string;
  strippedSegments: number;
}

export interface ValidatedAttachmentResult {
  buffer: Buffer;
  mimeType: "image/jpeg" | "application/pdf";
  width: number | null;
  height: number | null;
  sha256: string;
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

function hasValidJpegMagic(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/**
 * Memvalidasi dan mensterilkan file JPEG dari seluruh metadata EXIF/XMP/COM.
 * Mengembalikan buffer bersih beserta lebar, tinggi, dan sha256.
 */
export function validateAndStripJpegExif(raw: Buffer): SanitizedJpegResult {
  if (!raw || raw.length === 0) {
    throw new Error("Berkas foto kosong.");
  }
  if (raw.length > MAX_EVIDENCE_BYTES) {
    throw new Error("Ukuran foto melebihi batas maksimal 2 MB.");
  }
  if (!hasValidJpegMagic(raw)) {
    throw new Error("Format foto tidak valid; wajib berupa gambar JPEG asli.");
  }

  const chunks: Buffer[] = [Buffer.from([0xff, 0xd8])]; // SOI
  let pos = 2;
  let width = 0;
  let height = 0;
  let hasStartOfScan = false;
  let hasEndOfImage = false;
  let strippedSegments = 0;

  while (pos < raw.length) {
    if (raw[pos] !== 0xff) {
      throw new Error("Struktur berkas JPEG rusak dan tidak dapat didekode.");
    }

    // Lewati padding byte 0xFF berulang sesuai spesifikasi JPEG
    while (pos < raw.length && raw[pos] === 0xff) {
      pos += 1;
    }
    if (pos >= raw.length) {
      break;
    }

    const marker = raw[pos];
    pos += 1;

    // EOI (End of Image)
    if (marker === 0xd9) {
      chunks.push(Buffer.from([0xff, 0xd9]));
      hasEndOfImage = true;
      break;
    }

    // Standalone markers tanpa payload panjang (TEM, RST0..RST7)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(Buffer.from([0xff, marker]));
      continue;
    }

    // SOS (Start of Scan): sisa data sampai EOI merupakan bitstream terkompresi gambar
    if (marker === 0xda) {
      if (pos + 2 > raw.length) {
        throw new Error("Header SOS JPEG terpotong.");
      }
      const sosLen = raw.readUInt16BE(pos);
      if (sosLen < 2 || pos + sosLen > raw.length) {
        throw new Error("Panjang segmen SOS JPEG tidak valid.");
      }
      // Cari marker EOI (FF D9) di akhir stream
      const tailStart = pos - 2;
      const eoiPos = raw.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (eoiPos <= pos + sosLen - 1) {
        throw new Error("Berkas JPEG terpotong (tidak memiliki penanda akhir EOI).");
      }
      chunks.push(raw.subarray(tailStart, eoiPos + 2));
      hasStartOfScan = true;
      hasEndOfImage = true;
      break;
    }

    if (pos + 2 > raw.length) {
      throw new Error("Segmen panjang marker JPEG terpotong.");
    }
    const segLen = raw.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > raw.length) {
      throw new Error("Panjang segmen marker JPEG tidak valid.");
    }

    const segStart = pos - 2;
    const segEnd = pos + segLen;

    // Ekstrak dimensi dari SOF0..SOF15
    if (SOF_MARKERS.has(marker) && segLen >= 7) {
      height = raw.readUInt16BE(pos + 3);
      width = raw.readUInt16BE(pos + 5);
    }

    // Hapus APP1..APP15 (0xE1..0xEF — tempat EXIF GPS/kamera/XMP/IPTC disimpan) & COM (0xFE)
    // APP0 (0xE0 = JFIF) tetap dipertahankan agar kompatibel dengan semua penampil gambar.
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      strippedSegments += 1;
    } else {
      chunks.push(raw.subarray(segStart, segEnd));
    }

    pos = segEnd;
  }

  if (!hasStartOfScan || !hasEndOfImage) {
    throw new Error("Berkas JPEG tidak lengkap atau tidak dapat didekode.");
  }
  if (width < MIN_JPEG_WIDTH_PX || height < MIN_JPEG_HEIGHT_PX) {
    throw new Error(
      `Resolusi foto terlalu kecil (${width}x${height} px). Minimal ${MIN_JPEG_WIDTH_PX}x${MIN_JPEG_HEIGHT_PX} px.`
    );
  }

  const sanitized = Buffer.concat(chunks);
  const sha256 = crypto.createHash("sha256").update(sanitized).digest("hex");

  return {
    buffer: sanitized,
    width,
    height,
    sha256,
    strippedSegments
  };
}

/** Validasi lampiran Izin/Sakit (JPEG asli atau PDF asli <= 2 MB). */
export function validateLeaveAttachment(raw: Buffer): ValidatedAttachmentResult {
  if (!raw || raw.length === 0) {
    throw new Error("Lampiran bukti wajib diunggah.");
  }
  if (raw.length > MAX_EVIDENCE_BYTES) {
    throw new Error("Ukuran lampiran melebihi batas maksimal 2 MB.");
  }

  // Cek PDF magic bytes: %PDF-
  if (raw.length >= 5 && raw.subarray(0, 5).toString("ascii") === "%PDF-") {
    const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
    return {
      buffer: raw,
      mimeType: "application/pdf",
      width: null,
      height: null,
      sha256
    };
  }

  // Jika gambar, pakai validator JPEG yang sekaligus menghapus EXIF
  const cleanJpg = validateAndStripJpegExif(raw);
  return {
    buffer: cleanJpg.buffer,
    mimeType: "image/jpeg",
    width: cleanJpg.width,
    height: cleanJpg.height,
    sha256: cleanJpg.sha256
  };
}

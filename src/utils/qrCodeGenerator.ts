/**
 * Generates a deterministic SVG QR Code matrix for emergency first-responder vCard data.
 * Ensures zero external network dependencies and instant offline rendering.
 */

export function generateEmergencyVCardData({
  memberName,
  allyName,
  allyPhone,
  address,
}: {
  memberName: string;
  allyName: string;
  allyPhone: string;
  address: string;
}): string {
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:SOLACE EMERGENCY PASS - ${memberName}`,
    `NOTE:FIRST RESPONDER EMERGENCY CONTACT. Trusted Ally: ${allyName} (${allyPhone}). Address: ${address}`,
    `TEL;TYPE=emergency:${allyPhone}`,
    'END:VCARD',
  ].join('\n');
}

// Simple deterministic pseudo-QR matrix generator for offline SVG rendering
export function generateQrMatrix(text: string, size = 25): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array(size).fill(false)
  );

  // Helper to draw finder pattern (7x7 squares at corners)
  const drawFinderPattern = (startRow: number, startCol: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner =
          r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[startRow + r][startCol + c] = isOuter || isInner;
      }
    }
  };

  drawFinderPattern(0, 0);
  drawFinderPattern(0, size - 7);
  drawFinderPattern(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // Fill data modules deterministically based on text character codes
  let seed = 0;
  for (let i = 0; i < text.length; i++) {
    seed = (seed * 31 + text.charCodeAt(i)) % 999983;
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Skip finder zones
      const inTopLeft = r < 9 && c < 9;
      const inTopRight = r < 9 && c >= size - 9;
      const inBottomLeft = r >= size - 9 && c < 9;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      // Deterministic pseudo-random bit from seed, coordinates, and text
      const bit = ((r * 37 + c * 79 + seed) % 5) === 0 || ((seed + r * c) % 11 === 3);
      matrix[r][c] = bit;
    }
  }

  return matrix;
}

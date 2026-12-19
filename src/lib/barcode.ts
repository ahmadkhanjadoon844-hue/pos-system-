export function normalizeBarcode(value: string): string {
  return value
    .trim()
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, "");
}

export function barcodeMatches(value: string | null | undefined, barcode: string): boolean {
  if (!value) return false;
  return normalizeBarcode(value) === normalizeBarcode(barcode);
}

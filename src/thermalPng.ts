export type ThermalReceipt = {
  title: string;
  date: string;
  scope: string;
  counts: string;
  totals: { label: string; detail: string; amount: string }[];
  rows: { name: string; sku: string; counts: string; result: string; amount: string }[];
};

const dpi = 300;
const width = Math.round(80 / 25.4 * dpi);
const logicalWidth = 360;
const scale = width / logicalWidth;
const inset = 18;
const right = logicalWidth - inset;

function densityChunk() {
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4); // pHYs
  const pixelsPerMeter = Math.round(dpi / 0.0254);
  view.setUint32(8, pixelsPerMeter);
  view.setUint32(12, pixelsPerMeter);
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(17, crc ^ 0xffffffff);
  return chunk;
}

async function withPrintDensity(blob: Blob) {
  const buffer = await blob.arrayBuffer();
  const view = new DataView(buffer);
  const afterHeader = 33;
  const parts: BlobPart[] = [buffer.slice(0, afterHeader), densityChunk()];
  let start = afterHeader;
  while (start < buffer.byteLength) {
    const next = start + 12 + view.getUint32(start);
    const type = view.getUint32(start + 4);
    if (type === 0x49444154) break; // IDAT
    if (type !== 0x70485973) parts.push(buffer.slice(start, next)); // Replace any browser density.
    start = next;
  }
  parts.push(buffer.slice(start));
  return new Blob(parts, { type: 'image/png' });
}

export async function createThermalPng(receipt: ThermalReceipt) {
  const canvas = document.createElement('canvas');
  const drawing = canvas.getContext('2d');
  if (!drawing) throw new Error('Image export is unavailable in this browser.');
  const context = drawing;

  const commands: (() => void)[] = [];
  let y = 16;

  function text(value: string, x = inset, size = 15, bold = false, align: CanvasTextAlign = 'left') {
    const top = y;
    commands.push(() => {
      context.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
      context.textAlign = align;
      context.fillText(value, x, top);
    });
  }

  function line(value: string, size = 15, bold = false, centered = false) {
    text(value, centered ? logicalWidth / 2 : inset, size, bold, centered ? 'center' : 'left');
    y += size + 4;
  }

  function wrap(value: string, size: number, bold = false) {
    context.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
    let remaining = value;
    while (context.measureText(remaining).width > right - inset) {
      let end = 1;
      while (end < remaining.length && context.measureText(remaining.slice(0, end + 1)).width <= right - inset) end++;
      const space = remaining.lastIndexOf(' ', end);
      if (space > 0) end = space;
      line(remaining.slice(0, end), size, bold);
      remaining = remaining.slice(end).trimStart();
    }
    if (remaining) line(remaining, size, bold);
  }

  function divider() {
    const top = y + 3;
    commands.push(() => {
      context.beginPath();
      context.moveTo(inset, top);
      context.lineTo(right, top);
      context.stroke();
    });
    y += 9;
  }

  line('Pshycowork', 22, true, true);
  line(receipt.title, 16, false, true);
  line(receipt.date, 14, false, true);
  divider();
  for (const total of receipt.totals) {
    text(total.amount, right, 15, true, 'right');
    line(total.label, 15, true);
    if (total.detail) line(total.detail, 13);
  }
  line(receipt.counts, 14);
  divider();
  line(receipt.scope, 17, true);
  if (receipt.rows.length === 0) line('No items in this view.', 14);
  for (const row of receipt.rows) {
    wrap(row.name, 15, true);
    wrap([row.sku, row.counts].filter(Boolean).join(' · '), 13);
    context.font = '14px Arial, sans-serif';
    if (context.measureText(row.result).width > 205 && row.amount) {
      wrap(row.result, 14);
      line(row.amount, 14, true);
    } else {
      text(row.amount, right, 14, true, 'right');
      line(row.result, 14);
    }
    divider();
  }

  canvas.width = width;
  canvas.height = Math.ceil((y + 12) * scale);
  context.scale(scale, scale);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, logicalWidth, canvas.height / scale);
  context.fillStyle = '#000';
  context.strokeStyle = '#000';
  context.lineWidth = 0.75;
  context.textBaseline = 'top';
  commands.forEach(draw => draw());

  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create this receipt image. Try exporting a smaller filter.')), 'image/png');
  });
  return withPrintDensity(image);
}

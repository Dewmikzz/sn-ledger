export type RollWidth = '80' | '58';

export function printThermalSlip(source: HTMLElement | null, width: RollWidth = '80') {
  const root = document.documentElement;
  if (!source || root.dataset.ledgerPrint) return;

  root.dataset.ledgerPrint = width;
  source.dataset.thermalActive = '';
  const heightMm = Math.ceil(source.getBoundingClientRect().height * 25.4 / 96) + 2;
  const style = document.createElement('style');
  style.media = 'print';
  style.textContent = `@page { size: ${width}mm ${heightMm}mm; margin: 0; }`;
  document.head.append(style);

  const cleanup = () => {
    delete root.dataset.ledgerPrint;
    delete source.dataset.thermalActive;
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}

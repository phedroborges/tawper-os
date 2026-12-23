/**
 * Controle de fatiamento progressivo para listas longas (ex.: Carteira com centenas/milhares de contas).
 * Evita desenhar dezenas de milhares de nós no DOM de uma só vez, preservando altura variável de linhas e cartões.
 */

export const CARTEIRA_PAGE_SIZE = 50;

export function nextVisibleCount(current: number, total: number, step = CARTEIRA_PAGE_SIZE): number {
  if (total <= 0) return 0;
  const safeCurrent = Math.max(0, Math.floor(current));
  const safeStep = Math.max(1, Math.floor(step));
  return Math.min(total, safeCurrent + safeStep);
}

export function clampVisibleCount(requested: number, total: number, initial = CARTEIRA_PAGE_SIZE): number {
  if (total <= 0) return 0;
  const base = Math.max(Math.min(initial, total), Math.floor(requested));
  return Math.min(total, base);
}

export function remainingCount(visible: number, total: number): number {
  return Math.max(0, total - Math.max(0, visible));
}

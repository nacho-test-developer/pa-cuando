const COLORS = ['#6c4dd6', '#c2418f', '#c4581c', '#1f7a5c', '#2563b0', '#8a6d0b'];

export function avatarColor(name: string): string {
  const hash = [...name].reduce((total, char) => total * 31 + char.codePointAt(0)!, 7);
  return COLORS[hash % COLORS.length]!;
}

export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

/** Imagen SVG para los componentes de Framework7 que solo aceptan una URL. */
export function avatarImage(name: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${avatarColor(name)}"/><text x="20" y="26" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#fff">${initial(name)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg).replace(/\(/g, '%28').replace(/\)/g, '%29')}`;
}

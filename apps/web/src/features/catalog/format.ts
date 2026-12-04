/**
 * Contadores compactos para la interfaz en ingles: `1k`, `1.2k`, `123k`, `1.2M`.
 *
 * Se redondea a un decimal por debajo de 100 unidades y a entero por encima; si
 * el redondeo llega a 1000 se sube de escala, para no mostrar `1000k`.
 */
const UNITS = [
  { value: 1_000_000_000_000, suffix: 'T' },
  { value: 1_000_000_000, suffix: 'B' },
  { value: 1_000_000, suffix: 'M' },
  { value: 1_000, suffix: 'k' },
];

export function formatVotes(value: number): string {
  const count = Math.max(0, Math.trunc(value));
  if (count < 1000) return String(count);

  let index = UNITS.findIndex((unit) => count >= unit.value);
  let scaled = count / UNITS[index].value;
  let rounded = scaled < 100 ? Math.round(scaled * 10) / 10 : Math.round(scaled);

  if (rounded >= 1000 && index > 0) {
    index -= 1;
    scaled = count / UNITS[index].value;
    rounded = scaled < 100 ? Math.round(scaled * 10) / 10 : Math.round(scaled);
  }

  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}${UNITS[index].suffix}`;
}

// A model's context window as every list shows it: 8K ctx, 128K ctx, 1M ctx, 1B ctx. Makers count in thousands (128,000)
// or in 1,024s (131,072): both are 128K. num: writes the number the language's way (1.5M, 1,5M).
const UNITS = [['B', 1e9, 2 ** 30], ['M', 1e6, 2 ** 20], ['K', 1e3, 2 ** 10]];
export function ctxText(ctx, num = String) {
  const n = Number(ctx); if (!(n > 0)) return '';
  for (const [unit, thousands, binary] of UNITS) {
    const v = n / (n % 1000 === 0 ? thousands : binary);
    if (v >= 0.999) return `${num(unit === 'K' ? Math.round(v) : Number(v.toFixed(1)))}${unit} ctx`; // (1,047,576 is 1M too)
  }
  return `${num(n)} ctx`;
}

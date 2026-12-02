/** Cryptographically strong randomness for every tool that needs it (docs/SPEC.md §6). */

/** A uniformly random integer in [0, n), without modulo bias (rejection sampling). */
export function randomIndex(n: number, random: (buf: Uint32Array<ArrayBuffer>) => Uint32Array = (b) => crypto.getRandomValues(b)): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  while (true) {
    const x = random(buf)[0]!;
    if (x < limit) return x % n;
  }
}

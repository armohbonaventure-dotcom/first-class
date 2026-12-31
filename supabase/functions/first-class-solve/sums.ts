/** Finds sums that do not add up in text the AI wrote. It only judges plain arithmetic, such as
 * "0.8 × 10 × 15 / 0.2 = 600 W". Anything with letters or units on the left is left alone. */
const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+" };
const NUM = /^\d+(?:\.\d+)?/;

const tidy = (s: string) =>
  s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (x) => "^(" + [...x].map((y) => SUP[y]).join("") + ")")
    .replace(/(\d)[eE]([-+−]?\d+)(?!\w|\.\d)/g, (_, a, b) => `${a}×10^(${b.replace("−", "-")})`)
    .replace(/(\d)\s*[xX*·⋅]\s*(?=[\d(])/g, "$1×").replace(/\)\s*[xX*·⋅]\s*(?=[\d(])/g, ")×")
    .replace(/[−–]/g, "-").replace(/÷/g, "/").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");

/** Works out a sum. Gives null when it is not only numbers. */
export function calc(s: string): number | null {
  s = s.replace(/\s+/g, " ").trim();
  let i = 0;
  const gap = () => { while (s[i] === " ") i++; };
  const bad = () => { throw 0; };
  const atom = (): number => {
    gap();
    if (s[i] === "-") { i++; return -power(); }
    if (s[i] === "+") { i++; return power(); }
    if (s[i] === "√") { i++; return Math.sqrt(atom()); }
    if (s[i] === "(") { i++; const v = add(); gap(); if (s[i++] !== ")") bad(); return v; }
    const m = s.slice(i).match(NUM);
    if (!m) return bad() as never;
    i += m[0].length;
    return +m[0];
  };
  const power = (): number => { const v = atom(); gap(); if (s[i] === "^") { i++; return v ** power(); } return v; };
  const times = (): number => {
    let v = power();
    for (;;) {
      gap();
      if (s[i] === "×") { i++; v *= power(); } else if (s[i] === "/") { i++; v /= power(); } else if (s[i] === "(") v *= power(); else return v;
    }
  };
  function add(): number {
    let v = times();
    for (;;) { gap(); if (s[i] === "+") { i++; v += times(); } else if (s[i] === "-") { i++; v -= times(); } else return v; }
  }
  try { const v = add(); gap(); return i === s.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

/** Gives the first wrong sum, or "". */
export function wrongSum(text: string): string {
  for (const line of text.replace(/\n\s*(?==)/g, " ").split(/\n|→|⇒|;/)) {
    const part = line.split(/[=≈]/);
    for (let i = 0; i + 1 < part.length; i++) {
      // the sum starts after any words, as in "Multiply: 5 × 3"
      const left = tidy(part[i]).split(/: |, |\. /).pop()!.trim();
      const v = /[-+×/^√]/.test(left.replace(/^-/, "")) ? calc(left) : null;
      // sums made only of 0 and 1 may be binary or logic
      if (v === null || !/[2-9]/.test(left)) continue;
      const right = tidy(part[i + 1]).trim();
      // only a finished answer is judged. "8 × 3 / 2 = (8 × 3)" is working that goes on
      const n = right.match(/^-?\d+(?:\.\d+)?(?:×10\^(?:\([-+]?\d+\)|\d+))?(?![\d^])/);
      if (!n) continue;
      const last = n[0], unit = right.slice(last.length).trim();
      // 3x, 2y² and 5(x + 1) are algebra, not the number 3, 2 or 5
      if (/^(?:[a-cknp-rt-z]|[θαβλπ])(?![a-zA-Z])/.test(unit) || /^\(\s*[a-z]\s*[-+×/^)]/.test(unit)) continue;
      if (/^[-+×/^√]/.test(unit) || /^\.\d/.test(unit) || /^\(\s*[\d-]/.test(unit)) continue;
      const w = calc(last);
      if (w === null) continue;
      // how far rounding alone could move the written answer
      const m = last.match(/^-?\d+(?:\.(\d+))?(?:×10\^\(?(-?\d+))?/);
      const step = m ? 0.51 * 10 ** (-(m[1]?.length ?? 0) + +(m[2] ?? 0)) : 0;
      const ok = (x: number) => Math.abs(x - w) <= Math.max(0.02 * Math.abs(x), step);
      if (ok(v)) continue;
      // the answer may be in another unit, such as kPa for Pa, or a percentage
      if (unit[0] === "%" && ok(v * 100)) continue;
      if (/^[kKMGmµμncd]/.test(unit) && [1e3, 1e6, 1e9, 1e-3, 1e-6, 1e-9, 100, 0.01].some((k) => ok(v * k))) continue;
      return (part[i].trim() + " = " + part[i + 1].trim()).slice(0, 160);
    }
  }
  return "";
}

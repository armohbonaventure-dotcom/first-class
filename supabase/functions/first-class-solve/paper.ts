/** Checks each question the AI read from a past paper. Anything that could not be marked fairly is left out. */
export type Exam = { n: string; q: string; o: string[]; r: number; x: string; page: number; fig: number[] };

export function tidyWith(list: unknown[], plain: (line: string) => string, wrongSum: (text: string) => string | undefined | null | false): Exam[] {
  const clean = (v: unknown, n: number) => (typeof v === "string" ? v.split("\n").map(plain).join("\n").trim().slice(0, n) : "");
  const low = (s: string) => s.toLowerCase().replace(/[\s.]+/g, " ").trim();
  const out: Exam[] = [];
  for (const y of list.slice(0, 80)) {
    if (!y || typeof y !== "object") continue;
    const z = y as Record<string, unknown>;
    const q = clean(z.q, 900);
    // a letter left in front of every choice is taken off
    let o = (Array.isArray(z.o) ? z.o : []).map((x) => clean(x, 300));
    if (o.length > 1 && o.every((x, i) => new RegExp(`^\\(?${"ABCDEFGH"[i]}[.)]\\s*\\S`, "i").test(x))) o = o.map((x) => x.replace(/^\(?[A-H][.)]\s*/i, ""));
    const m = String(z.right ?? "").trim().match(/^\(?([A-H])\b/i);
    const r = m ? m[1].toUpperCase().charCodeAt(0) - 65 : -1;
    if (!q || /\[cannot read\]/i.test(q + o.join(" ")) || o.length < 2 || o.length > 5 || o.some((x) => !x) || new Set(o.map(low)).size < o.length || r < 0 || r >= o.length) continue;
    let x = clean(z.why, 500);
    if (x && wrongSum(x)) x = "";
    const f = (Array.isArray(z.fig) ? z.fig : []).map(Number);
    const fig = f.length === 4 && f.every((v) => v >= 0 && v <= 100) && f[2] > f[0] && f[3] > f[1] ? f : [];
    out.push({ n: String(z.n ?? "").replace(/\D.*$/, "").slice(0, 4), q, o, r, x, page: z.page === 2 ? 2 : 1, fig });
  }
  return out;
}

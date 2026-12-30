/** Checks each question the AI read from a past paper. Anything that could not be marked fairly is left out. */
export type Exam = { n: string; q: string; o: string[]; r: number; x: string; page: number; fig: number[] };

/** Where a picture is on its page, as left, top, right, bottom in parts of 100, and the questions that use it. */
export type Box = { at: number[]; q: string[] };
const num = (x: unknown) => String(x ?? "").replace(/^\D+/, "").replace(/\D.*$/, "").slice(0, 4);

export function boxes(text: string): Box[] {
  try {
    const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    return (Array.isArray(list) ? list : []).flatMap((x) => {
      const b = (Array.isArray(x?.box_2d) ? x.box_2d : []).map(Number);
      if (b.length !== 4 || b.some((v: number) => !(v >= 0 && v <= 1000))) return [];
      const at = [b[1], b[0], b[3], b[2]].map((v) => v / 10);
      if (at[2] - at[0] < 4 || at[3] - at[1] < 2) return [];
      return [{ at, q: (Array.isArray(x.questions) ? x.questions : [x.questions]).map(num).filter(Boolean) }];
    }).slice(0, 30);
  } catch { return []; }
}

const NEEDS = /\b(diagram|figure|fig\.? ?\d|(graph|circuit|picture|drawing|curve|structure|table|network)s?\b.{0,40}\b(below|above|shown)|(below|shown|following) (graph|circuit|picture|drawing|curve|structure|table|network))/i;

/** A question that did not make it into the exam, so the student can be told and can add it. */
export type Left = { n: string; q: string; why: "written" | "unread" | "unsure"; page: number };

export function leftOut(list: unknown, plain: (line: string) => string): Left[] {
  return (Array.isArray(list) ? list : []).slice(0, 40).flatMap((x) => {
    const n = num(x?.n), q = typeof x?.q === "string" ? plain(x.q).trim().slice(0, 900) : "";
    return n || q ? [{ n, q, why: x.why === "written" || x.why === "unread" ? x.why : "unsure" as const, page: x.page === 2 ? 2 : 1 }] : [];
  });
}

export function tidyWith(list: unknown[], plain: (line: string) => string, wrongSum: (text: string) => string | undefined | null | false, found: Box[][] = [], left: Left[] = []): Exam[] {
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
    const bad = !q || /\[cannot read\]/i.test(q + o.join(" ")) || o.length < 2 || o.length > 5 || o.some((x) => !x) || new Set(o.map(low)).size < o.length || r < 0 || r >= o.length;
    if (bad) {
      if (q || num(z.n)) left.push({ n: num(z.n), q, why: /\[cannot read\]/i.test(q + o.join(" ")) ? "unread" : "unsure", page: z.page === 2 ? 2 : 1 });
      continue;
    }
    let x = clean(z.why, 500);
    if (x && wrongSum(x)) x = "";
    const n = num(z.n), page = z.page === 2 ? 2 : 1, near = found[page - 1];
    let fig: number[] = [];
    if (near) {
      const own = near.find((b) => n && b.q.includes(n)), free = near.filter((b) => !b.q.length);
      if (own) fig = own.at;
      // a picture that could not be placed is still shown, as the whole page
      else if (z.pic === true || NEEDS.test(q)) fig = near.length === 1 && free.length === 1 ? free[0].at : [0, 0, 100, 100];
    }
    out.push({ n, q, o, r, x, page, fig });
  }
  return out;
}

// Finds free reading for a topic: Wikipedia, open research papers (OpenAlex, Europe PMC, arXiv). No AI is used here.
// Only the topic is sent to them, never anything about the student.
export type Src = { k: "wiki" | "pmc" | "arxiv" | "paper"; id: string; t: string; by: string; y: string; s: string; u: string; pdf: string; lic: string };

const UA = { "user-agent": "study-app/1.0", accept: "application/json, application/xml;q=0.9, */*;q=0.8" };
const get = async (u: string, ms = 9_000) => {
  const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(new URL(u).hostname + " " + r.status, { cause: r.status });
  return r;
};
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "-", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", mu: "µ", micro: "µ", deg: "°", times: "×", plusmn: "±" };
const ents = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
  if (e[0] !== "#") return NAMED[e] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
});
const bare = (s: unknown) => ents(String(s ?? "").replace(/<[^>]*>/g, "")).replace(/<\/?[a-z][a-z0-9:]*( [^<>]*)?\/?>/gi, "").replace(/\s+/g, " ").trim();
const https = (u: unknown) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(u) && u.length < 500 ? u : "";

const SKIP = new Set("the and for with from into its their that this how what why are was were introduction basic basics principles general study methods method using use theory applied advanced".split(" "));
const stem = (w: string) => w.replace(/ies$/, "y").replace(/(ing|ed|es|s|e)$/, "");
export const words = (s: string) => [...new Set((s.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !SKIP.has(w)).map(stem))];
/** keeps only what is really about the topic */
export const near = (topic: string[], s: { t: string; s: string }) => {
  if (!topic.length) return 0;
  const t = new Set(words(s.t)), a = new Set(words(s.s));
  let n = 0, h = 0;
  for (const w of topic) if (t.has(w)) { n++; h++; } else if (a.has(w)) n++;
  return n / topic.length + h / topic.length;
};

async function wiki(q: string): Promise<Src[]> {
  const r = await (await get("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: q, gsrlimit: "4", gsrnamespace: "0", prop: "extracts|info|pageprops", exintro: "1", explaintext: "1", exlimit: "max", inprop: "url", ppprop: "disambiguation" }))).json();
  return (r.query?.pages ?? []).filter((p: any) => !p.pageprops && p.extract?.length > 120).sort((a: any, b: any) => a.index - b.index)
    .map((p: any) => ({ k: "wiki", id: String(p.pageid), t: bare(p.title), by: "Wikipedia", y: "", s: bare(p.extract).slice(0, 700), u: https(p.fullurl), pdf: "", lic: "CC BY-SA 4.0" }));
}
/** OpenAlex gives a summary as a list of places for each word */
export const unfold = (x: Record<string, number[]> | null) => {
  const o: string[] = [];
  for (const [w, at] of Object.entries(x ?? {})) for (const i of at) if (i < 1000) o[i] = w;
  return bare(o.filter(Boolean).join(" ").replace(/^abstract[:.\s]+/i, ""));
};
async function openalex(q: string): Promise<Src[]> {
  const r = await (await get("https://api.openalex.org/works?" + new URLSearchParams({ search: q, filter: "is_oa:true,language:en,has_abstract:true,is_retracted:false", per_page: "15", select: "id,display_name,publication_year,authorships,abstract_inverted_index,best_oa_location,ids" }))).json();
  return (r.results ?? []).map((p: any) => {
    const pmc = String(p.ids?.pmcid ?? "").match(/(\d{4,9})\/?$/)?.[1], l = p.best_oa_location ?? {}, a = p.authorships ?? [];
    const ax = String(l.landing_page_url ?? "").match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/)?.[1];
    return { k: pmc ? "pmc" : ax ? "arxiv" : "paper", id: pmc ? "PMC" + pmc : ax ?? String(p.id).split("/").pop()!, t: bare(p.display_name), by: bare(a[0]?.author?.display_name) + (a.length > 1 ? " and others" : ""), y: String(p.publication_year ?? ""), s: unfold(p.abstract_inverted_index).slice(0, 1100), u: https(l.landing_page_url) || https(p.id), pdf: ax ? "https://arxiv.org/pdf/" + ax : https(l.pdf_url), lic: bare(l.license) };
  });
}
async function pmc(q: string): Promise<Src[]> {
  const r = await (await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + new URLSearchParams({ query: `(${q.replace(/[^\p{L}\p{N} -]/gu, " ")}) AND OPEN_ACCESS:y AND IN_EPMC:y AND LANG:eng`, format: "json", resultType: "core", pageSize: "8" }))).json();
  return (r.resultList?.result ?? []).filter((p: any) => /^PMC\d+$/.test(p.pmcid ?? "")).map((p: any) => ({ k: "pmc", id: p.pmcid, t: bare(p.title).replace(/\.$/, ""), by: bare(p.authorString).split(",")[0] + (/,/.test(p.authorString ?? "") ? " and others" : ""), y: String(p.pubYear ?? ""), s: bare(p.abstractText).slice(0, 1100), u: "https://europepmc.org/article/PMC/" + p.pmcid, pdf: "", lic: bare(p.license) }));
}
async function arxiv(q: string): Promise<Src[]> {
  const x = await (await get("https://export.arxiv.org/api/query?" + new URLSearchParams({ search_query: words(q).length ? q.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 6).map((w) => "all:" + w).join(" AND ") : "all:" + q, max_results: "6", sortBy: "relevance" }))).text();
  return x.split("<entry>").slice(1).map((e) => {
    const f = (n: string) => bare(e.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1]), id = f("id").match(/abs\/([\w.\/-]+?)(v\d+)?$/)?.[1] ?? "", a = e.match(/<name>/g)?.length ?? 0;
    return { k: "arxiv" as const, id, t: f("title"), by: f("name") + (a > 1 ? " and others" : ""), y: f("published").slice(0, 4), s: f("summary").slice(0, 1100), u: "https://arxiv.org/abs/" + id, pdf: "https://arxiv.org/pdf/" + id, lic: "" };
  }).filter((s) => /^[\w.\/-]{6,30}$/.test(s.id));
}

const LIFE = /bio|health|medic|nurs|pharm|anatom|physiol|disease|cell|gene|agri|food|plant|animal|vet|chem|drug|dent/i;
const SUMS = /phys|math|calcul|algebra|statist|comput|program|data|electr|mechan|engineer|econom|quantum|circuit|signal|thermo|fluid|distill|reactor/i;

export async function find(topic: string, course: string): Promise<{ l: Src[]; ok: boolean }> {
  const all = topic + " " + course, w = words(topic);
  const got = await Promise.allSettled([wiki(topic), openalex(topic), ...(LIFE.test(all) ? [pmc(topic)] : []), ...(SUMS.test(all) ? [arxiv(topic)] : [])]);
  for (const g of got) if (g.status === "rejected") console.error("find", String(g.reason).slice(0, 200));
  const lists = got.map((g) => g.status === "fulfilled" ? g.value : []), seen = new Set<string>(), key = (s: Src) => words(s.t).join(" ");
  const rank = (l: Src[], min: number) => l.filter((s) => s.t && s.u && s.s.length > 80).map((s, i) => ({ s, n: near(w, s) + (s.k === "pmc" ? .25 : s.k === "arxiv" ? .1 : 0) + (/\b(review|overview|introduction|tutorial|principles)\b/i.test(s.t) ? .25 : 0) - i * .03, r: near(w, s) })).filter((x) => x.r >= min).sort((a, b) => b.n - a.n).map((x) => x.s);
  const l = [...rank(lists[0], .5).slice(0, 3), ...rank(lists.slice(1).flat(), .6)].filter((s) => { const k = key(s); return !seen.has(k) && !!seen.add(k); }).slice(0, 11);
  // an answer is remembered only when every library replied
  return { l, ok: got.every((g) => g.status === "fulfilled") && l.length > 0 };
}

/** The words of one open article. Only these two libraries, by number, so no other address can be asked for */
export function jats(x: string): string {
  const part = (n: string) => x.match(new RegExp(`<${n}[\\s>][\\s\\S]*?</${n}>`))?.[0] ?? "";
  return ents((part("abstract") + "\n\n" + (x.match(/<body[\s>][\s\S]*<\/body>/)?.[0] ?? ""))
    .replace(/<(tex-math|xref|alternatives|graphic|media|supplementary-material|ref-list|label)\b[^>]*\/>/g, "").replace(/<(tex-math|supplementary-material|ref-list)\b[\s\S]*?<\/\1>/g, "").replace(/<xref\b[^>]*ref-type="bibr"[^>]*>[\s\S]*?<\/xref>/g, "")
    .replace(/\s+/g, " ").replace(/<\/t[dh]>/g, " | ").replace(/<\/(p|title|tr|caption|list-item|abstract|disp-formula)>/g, "\n\n").replace(/<sup>(\d)<\/sup>/g, (_, d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d]).replace(/<sub>(\d)<\/sub>/g, (_, d) => "₀₁₂₃₄₅₆₇₈₉"[+d]).replace(/<[^>]*>/g, ""))
    .replace(/[[(][\s,;–-]*[\])]/g, "").replace(/[ \t]+/g, " ").replace(/ ([.,;])/g, "$1").replace(/ ?\n[\n ]*/g, "\n\n").trim();
}
export async function whole(k: unknown, id: unknown): Promise<string> {
  if (k === "wiki" && typeof id === "string" && /^\d{1,10}$/.test(id)) {
    const r = await (await get("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", formatversion: "2", pageids: id, prop: "extracts", explaintext: "1" }), 15_000)).json();
    return String(r.query?.pages?.[0]?.extract ?? "").replace(/\n=+ (See also|References|Notes|Citations|Further reading|External links|Bibliography|Sources) =+[\s\S]*$/, "").replace(/^=+ (.*?) =+$/gm, "$1").replace(/\{\\displaystyle[^\n]*/g, "").replace(/\n[\s\n]*\n/g, "\n\n").trim().slice(0, 200_000);
  }
  if (k === "pmc" && typeof id === "string" && /^PMC\d{4,9}$/.test(id)) {
    const x = await get(`https://www.ebi.ac.uk/europepmc/webservices/rest/${id}/fullTextXML`, 15_000).then((r) => r.text()).catch((e) => { if (e?.cause === 404) return ""; throw e; });
    return x.length > 6_000_000 ? "" : jats(x).slice(0, 200_000);
  }
  return "";
}

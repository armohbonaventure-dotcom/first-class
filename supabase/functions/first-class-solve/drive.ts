/** Opens a Google Drive link that a student shared as "Anyone with the link". The browser may not read Drive itself.
 * Only an id is taken from the link, and only these Google addresses are ever opened. */
export type Drive = { kind: "file" | "folder" | "document" | "presentation"; id: string; key: string };

const ID = /^[\w-]{15,80}$/;
export function driveLink(link: string): Drive | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(link) ? link : "https://" + link); } catch { return null; }
  const p = u.pathname, key = /^[\w-]{1,60}$/.test(u.searchParams.get("resourcekey") ?? "") ? u.searchParams.get("resourcekey")! : "";
  const made = (kind: Drive["kind"], id?: string | null) => id && ID.test(id) ? { kind, id, key } : null;
  if (u.hostname === "docs.google.com") {
    const m = p.match(/^\/(?:a\/[^/]+\/)?(document|presentation|file)\/(?:u\/\d+\/)?d\/([\w-]+)/);
    return m ? made(m[1] as Drive["kind"], m[2]) : null;
  }
  if (u.hostname !== "drive.google.com") return null;
  const f = p.match(/\/folders\/([\w-]+)/), d = p.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]+)/);
  if (f) return made("folder", f[1]);
  if (d) return made("file", d[1]);
  if (/^\/(open|uc)\b/.test(p)) return made("file", u.searchParams.get("id"));
  return null;
}

const plainText = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return ""; } })
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();

export type Entry = { kind: Drive["kind"]; id: string; name: string };
export function entries(html: string): Entry[] {
  const out: Entry[] = [];
  for (const part of html.split(/(?=<div class="flip-entry")/).slice(1)) {
    const a = part.match(/href="([^"]+)"/), n = part.match(/class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/);
    const d = a && driveLink(a[1].replace(/&amp;/g, "&")), name = n ? plainText(n[1]).slice(0, 120) : "";
    if (d && name && !out.some((x) => x.id === d.id)) out.push({ kind: d.kind, id: d.id, name });
  }
  return out.slice(0, 200);
}

export const MAX_FILE = 40_000_000;
const google = (h: string) => h === "drive.google.com" || h === "docs.google.com" || h === "drive.usercontent.google.com" || /^doc-[\w-]+\.googleusercontent\.com$/.test(h) || /^doc-[\w-]+-(docs|sheets|slides|apps-viewer)\.googleusercontent\.com$/.test(h);

/** Follows a redirect only while it stays with Google's own file addresses. A sign-in page means the file is private. */
async function open(url: string, get: typeof fetch): Promise<Response> {
  for (let i = 0; i < 6; i++) {
    const r = await get(url, { redirect: "manual", signal: AbortSignal.timeout(40_000), headers: { "user-agent": "Mozilla/5.0" } });
    if (r.status < 300 || r.status > 399) return r;
    const to = new URL(r.headers.get("location") ?? "", url);
    await r.body?.cancel();
    if (to.protocol !== "https:" || !google(to.hostname)) throw "private";
    url = to.href;
  }
  throw "bad";
}

export async function readDrive(d: Drive, get: typeof fetch = fetch): Promise<{ list: Entry[] } | { name: string; type: string; body: ReadableStream<Uint8Array>; size: number }> {
  const key = d.key ? "&resourcekey=" + d.key : "";
  if (d.kind === "folder") {
    const r = await open(`https://drive.google.com/embeddedfolderview?id=${d.id}${key}`, get);
    if (!r.ok) { await r.body?.cancel(); throw "private"; }
    const html = (await r.text()).slice(0, 3_000_000);
    if (!/flip-entr|flip-list/.test(html)) throw "private";
    return { list: entries(html) };
  }
  const r = await open(d.kind === "document" ? `https://docs.google.com/document/d/${d.id}/export?format=pdf${key}`
    : d.kind === "presentation" ? `https://docs.google.com/presentation/d/${d.id}/export/pdf${key ? "?" + key.slice(1) : ""}`
    : `https://drive.usercontent.google.com/download?id=${d.id}&export=download&confirm=t${key}`, get);
  const type = (r.headers.get("content-type") ?? "").split(";")[0].trim(), cd = r.headers.get("content-disposition") ?? "";
  if (!r.ok || !r.body || (type === "text/html" && !cd)) {
    await r.body?.cancel();
    throw r.status === 429 || r.status >= 500 ? "busy" : "private";
  }
  const size = Number(r.headers.get("content-length") ?? 0);
  if (size > MAX_FILE) { await r.body.cancel(); throw "big"; }
  let name = "";
  try { name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ?? ""); } catch { /* use the other form */ }
  name = (name || cd.match(/filename="([^"]+)"/)?.[1] || "File").replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 120);
  // stops a file that says nothing about its size from running on for ever
  let got = 0;
  const body = r.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(x, c) { got += x.length; if (got > MAX_FILE) c.error("big"); else c.enqueue(x); } }));
  return { name, type, body, size };
}

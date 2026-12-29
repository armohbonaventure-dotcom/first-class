// First Class: small Cloudflare helper. Only the First Class server can use it.
// KEY_HASH is the SHA-256 of the private token the server sends.
// /see reads photos, /chat solves and writes lessons (it is fast, but cannot see pictures)
const MODELS = { "/see": "@cf/google/gemma-4-26b-a4b-it", "/chat": "@cf/openai/gpt-oss-120b" };
const hash = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export default {
  async fetch(req, env) {
    const sent = (req.headers.get("authorization") || "").replace(/^Bearer /, "").slice(0, 200);
    const want = Uint8Array.from(env.KEY_HASH.match(/../g), (x) => parseInt(x, 16));
    if (!crypto.subtle.timingSafeEqual(await hash(sent), want)) return new Response("no", { status: 403 });
    if (req.method !== "POST") return new Response("no", { status: 405 });
    const path = new URL(req.url).pathname;
    try {
      if (MODELS[path]) {
        const body = await req.json();
        const r = await env.AI.run(MODELS[path], body);
        return body.stream ? new Response(r, { headers: { "content-type": "text/event-stream" } }) : Response.json(r);
      }
      if (path === "/pdf") {
        const blob = new Blob([await req.arrayBuffer()], { type: "application/pdf" });
        return Response.json(await env.AI.toMarkdown({ name: "slides.pdf", blob }));
      }
    } catch (e) {
      const error = String(e?.message || e).slice(0, 300);
      console.error(JSON.stringify({ path, error }));
      return Response.json({ error }, { status: /\b30(36|40)\b|free allocation|capacity/i.test(error) ? 429 : 502 });
    }
    return new Response("no", { status: 404 });
  },
  // Every 15 minutes it asks the server to send the reminders that are due. In the last hour of the day it also asks for
  // one common lesson every 5 minutes, so the free allowance students left over is not wasted.
  async scheduled(e, env) {
    const job = e.cron === "*/5 23 * * *" ? "lesson" : "remind";
    const r = await fetch(env.SERVER, { method: "POST", headers: { "x-fc-cron": env.CRON_KEY, "content-type": "application/json" }, body: JSON.stringify({ job }) });
    console.log(JSON.stringify({ job, status: r.status, result: (await r.text()).slice(0, 300) }));
  },
};

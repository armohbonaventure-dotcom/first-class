// Live news for every field: at least 30 headlines each, newest first. A few feeds are read every 15 minutes, so all of them come round about once an hour.
// Phys.org, Tech Xplore and Medical Xpress let other sites show their headlines free, unchanged, with a credit and a link. The Conversation is under
// Creative Commons. Today in Energy comes from the U.S. government and is in the public domain. GDELT is an open index of world news: only the
// headline, the name of the paper and the link are used.
import { FIELDS, SAD, type Story } from "./news.ts";
const T = "https://techxplore.com/rss-feed/", P = "https://phys.org/rss-feed/", M = "https://medicalxpress.com/rss-feed/", C = (x: string) => `https://theconversation.com/${x}/articles.atom`;
/** One feed and the fields it feeds. A field with ? takes only headlines that match its own words. */
const L: [string, string][] = [
  ["https://www.eia.gov/rss/todayinenergy.xml", "petro elec?"],
  [T, "mech? comp? elec? arch? civil? petro? chem? busi? mine? all"],
  [T + "energy-green-tech-news/", "petro? elec? chem? mech? mine?"], [T + "electronics-news/", "elec comp? phys?"], [T + "materials-manufacturing-news/", "mech chem mine? civil? petro?"],
  [T + "buildings-infrastructure-news/", "civil arch"], [T + "transportation-news/", "mech civil?"], [T + "robotics-news/", "mech comp"], [T + "climate-tech-news/", "petro? chem? civil? elec? arch?"],
  [T + "machine-learning-ai-news/", "comp math?"], [T + "computer-sciences-news/", "comp math?"], [T + "security-news/", "comp"], [T + "business-tech-news/", "busi econ?"], [T + "policy-society-news/", "law? poli? busi? econ? educ? soci?"],
  [P + "chemistry-news/", "chmy chem? petro?"], [P + "chemistry-news/materials-science/", "chem mech? petro? civil?"], [P + "chemistry-news/synthesis-catalysis/", "petro? chem chmy"], [P + "chemistry-news/physical-chemistry/", "chmy chem?"], [P + "chemistry-news/biochemistry/", "biol chmy heal?"],
  [P + "physics-news/", "phys math?"], [P + "physics-news/materials/", "phys elec? mech?"], [P + "physics-news/nanotechnology/", "phys chem? elec?"], [P + "space-news/space-exploration/", "phys mech?"],
  [P + "earth-news/earth-sciences/", "mine civil? petro?"], [P + "earth-news/pollution/", "chem? petro? civil? mine?"], [P + "earth-news/sustainability/", "agri? arch? civil? econ? petro?"], [P + "earth-news/weather-climate/", "agri? civil? arch?"], [P + "space-news/planetary-sciences/", "mine?"],
  [P + "biology-news/", "biol agri?"], [P + "biology-news/cell-molecular/", "biol heal?"], [P + "biology-news/microbiology/", "biol heal? agri?"], [P + "biology-news/biotechnology/", "biol agri? chem?"], [P + "biology-news/plants/", "agri biol"], [P + "science-news/agriculture/", "agri"],
  [P + "science-news/mathematics/", "math"], [P + "science-news/", "all math? hist?"], [P + "science-news/history-philosophy/", "hist arts?"], [P + "science-news/language-culture/", "engl arts hist?"], [P + "archaeology-news/", "hist arts?"],
  [P + "social-sciences-news/", "soci law? educ? poli? busi? econ? psyc? engl?"], [P + "social-sciences-news/economics-business/", "econ busi"], [P + "social-sciences-news/education/", "educ psyc? math? engl?"], [P + "social-sciences-news/sociology/", "soci psyc? law?"], [P + "social-sciences-news/political-science/", "poli law?"], [P + "social-sciences-news/media/", "engl arts soci?"],
  [M, "heal nurs? psyc? biol? all?"], [M + "hospital-medicine-news/", "nurs heal"], [M + "medications-news/", "heal nurs?"], [M + "infectious-diseases-news/", "heal nurs? biol?"], [M + "family-medicine-news/", "nurs"], [M + "critical-care-medicine-news/", "nurs"], [M + "pregnancy-news/", "nurs"], [M + "mental-health-news/", "psyc nurs?"], [M + "psychiatry-news/", "psyc"], [M + "neurology-news/", "psyc? heal"],
  [C("africa"), "poli? econ? educ? soci? agri? law? arts? hist? engl? heal? busi? civil? arch? mine? petro? elec? all"], [C("africa/business"), "econ busi"], [C("africa/politics"), "poli law?"], [C("africa/arts"), "arts engl? hist?"], [C("africa/education"), "educ"], [C("africa/environment"), "agri? mine? civil? petro?"],
  [C("us/arts"), "arts engl?"], [C("uk/arts"), "arts engl? hist?"], [C("uk/politics"), "poli law?"], [C("uk/business"), "busi econ"], [C("us/education"), "educ"], [C("topics/law-78"), "law"], [C("topics/courts-5462"), "law"], [C("topics/human-rights-109"), "law?"], [C("topics/constitution-1465"), "law"], [C("topics/us-supreme-court-7502"), "law"], 
  [C("topics/oil-and-gas-6272"), "petro"], [C("topics/petroleum-3240"), "petro"], [C("topics/energy-662"), "petro? elec"], [C("topics/infrastructure-848"), "civil arch?"], [C("topics/civil-engineering-18947"), "civil"], [C("topics/urban-planning-1404"), "arch civil?"], [C("topics/architecture-507"), "arch arts?"], [C("topics/mining-293"), "mine"], [C("topics/mathematics-98"), "math"], [C("topics/statistics-1430"), "math"],
];
/** what goes to a field from a mixed feed */
const WORDS: Record<string, RegExp> = Object.assign(Object.fromEntries(Object.entries(FIELDS).map(([k, v]) => [k, v[1]])), {
  petro: /\b(oil|gas|gasoline|petrol\w*|refiner\w*|plastics?|polymers?|fuels?|hydrocarbons?|methane|ethylene|propane|catalysts?|catalysis|LNG|hydrogen|carbon capture|CO₂|CO2|drilling|wells?|crude|petrochemicals?)\b/i,
  chem: /\b(catal\w+|chemicals?|reactors?|plastics?|polymers?|fuels?|hydrogen|ammonia|membranes?|electroly\w+|batter\w+|carbon capture|CO₂|CO2|recycl\w+|wastewater|solvents?|fertili[sz]er)\b/i,
  civil: /\b(bridges?|roads?|concrete|cement|dams?|floods?|flooding|buildings?|railways?|rail|infrastructure|steel|construction|tunnels?|earthquakes?|landslides?|drainage|water supply|sewage|asphalt)\b/i,
  elec: /\b(electric\w*|grid|solar|batter\w+|chips?|semiconductors?|circuits?|transistors?|power (plants?|lines?|supply|systems?)|sensors?|antennas?|wireless|memory device)\b/i,
  mech: /\b(engines?|manufactur\w+|aircraft|airplanes?|vehicles?|cars?|robot\w*|alloys?|3D[- ]print\w*|machines?|turbines?|rockets?|drones?|mechanical|engineers?)\b/i,
  mine: /\b(mines?|mining|minerals?|gold|lithium|cobalt|copper|rocks?|earthquakes?|volcan\w+|geolog\w+|rare earths?|magma|tectonic|ore|deposits?)\b/i,
  arch: /\b(buildings?|hous(e|es|ing)|homes?|cit(y|ies)|architect\w*|urban|concrete|construction|neighbou?rhoods?|planning)\b/i,
  law: /\b(laws?|courts?|legal\w*|judges?|judicial|rights|constitution\w*|justice|lawyers?|legislation|regulat\w+|treaty|copyright)\b/i,
  nurs: /\b(nurs\w+|midwi\w+|hospitals?|patients?|caregivers?|care|bedside|clinic\w*|newborns?|pregnan\w+)\b/i,
  arts: /\b(art|arts|artists?|music\w*|films?|movies?|design\w*|paint\w+|dance\w*|museums?|fashion|theatre|sculpt\w+|photograph\w+)\b/i,
  engl: /\b(books?|novels?|poet\w*|poems?|languages?|words?|writ(er|ers|ing)|litera\w+|stor(y|ies)|read(ing|ers)?|authors?)\b/i,
  educ: /\b(schools?|teach\w*|students?|learn\w*|universit\w+|educat\w+|classrooms?|pupils?|literacy)\b/i,
  econ: /\b(econom\w+|prices?|trade|inflation|debts?|jobs|markets?|tax(es)?|income|wages?|tariffs?|poverty)\b/i,
  busi: /\b(business\w*|banks?|banking|accounting|audit\w*|markets?|marketing|compan(y|ies)|financ\w+|trade|retail\w*|start-?ups?|investors?|firms?|consumers?)\b/i,
  poli: /\b(politic\w*|elections?|governments?|democra\w+|policy|policies|voters?|voting|parliament|president\w*|diploma\w+)\b/i,
  hist: /\b(histor\w+|ancient|centur(y|ies)|archaeolog\w+|empires?|kingdoms?|medieval|colonial)\b/i,
  psyc: /\b(mental|brains?|mind|behaviou?r\w*|emotion\w*|memory|psycholog\w+|anxiety|depress\w+|stress|cognit\w+|sleep)\b/i,
  agri: /\b(farm\w*|crops?|soils?|livestock|harvests?|rice|maize|corn|wheat|cocoa|cassava|fertili[sz]er\w*|pests?|cattle|poultry|irrigation|agricultur\w+|seeds?|drought)\b/i,
  biol: /\b(cells?|genes?|genetic\w*|genom\w+|proteins?|bacteri\w+|virus\w*|enzymes?|DNA|RNA|microb\w+)\b/i,
  math: /\b(math\w*|statistic\w*|equations?|geometr\w+|theorems?|proofs?|probabilit\w+|algorithms?|numbers?)\b/i,
  comp: /\b(AI|comput\w+|data|software|cyber\w*|algorithms?|robots?|chips?|internet|chatbots?|language models?|apps?|hack\w*|quantum)\b/i,
  heal: /\b(drugs?|medicines?|vaccin\w+|treatments?|disease\w*|malaria|patients?|health|cancer|infections?|antibiotics?|therap\w+)\b/i,
  phys: /\b(physic\w*|quantum|light|lasers?|photon\w*|particles?|magnet\w+|semiconductor\w*|superconduct\w+)\b/i,
  soci: /\b(social|societ\w+|communit(y|ies)|famil(y|ies)|cultur\w+|migra\w+|inequalit\w+|gender|youth|religio\w+)\b/i,
});
export const FEEDS = L.map(([u]) => u);
export type Item = Story & { at: string; f: string[] };
/** one feed's stories, each with the fields it belongs to */
export function sort(u: string, l: Story[]): Item[] {
  const to = (L.find((x) => x[0] === u)?.[1] ?? "").split(" ").filter(Boolean);
  return l.filter((s) => s.at && !SAD.test(s.t) && !/\b(une|les|dans|est|sur|comment|pourquoi|el|los|para|por)\b.*\b(de|la|le|du|des|en|et|que|y)\b/i.test(s.t) && !/\b(podcast|quiz|crossword|webinar|sponsored)\b/i.test(s.t)).map((s) => ({ ...s, at: s.at!, f: to.filter((f) => !f.endsWith("?") || WORDS[f.slice(0, -1)].test(s.t)).map((f) => f.replace("?", "")) })).filter((s) => s.f.length);
}
/** World news: what to ask for, for the fields that move with the industry or with Ghana. */
const WORLD: Record<string, string> = {
  petro: '(refinery OR petrochemical OR "crude oil" OR LNG OR "oil and gas")', elec: '("power grid" OR "solar power" OR "electricity supply" OR "power plant")', civil: '("road construction" OR "new bridge" OR "infrastructure project" OR "civil engineering")',
  mine: '("gold mining" OR "lithium mine" OR "mining company" OR minerals)', econ: '(inflation OR "economic growth" OR "central bank" OR "interest rate")', busi: '("small businesses" OR "stock exchange" OR startup OR "banking sector")',
  law: '("supreme court" OR "high court" OR "court of appeal")', agri: '(cocoa OR farmers OR fertilizer OR "crop yields")', arch: '("housing project" OR "affordable housing" OR "urban planning")', educ: '(universities OR "higher education" OR "university students")',
  comp: '("artificial intelligence" OR cybersecurity OR "data centre" OR software)', mech: '(automotive OR "aircraft engine" OR manufacturing OR "electric vehicles")', nurs: '(nurses OR midwives)', heal: '("public health" OR vaccine OR "health ministry")', chem: '("chemical plant" OR fertilizer OR "green hydrogen" OR chemicals)',
};
export const WORLDS = Object.keys(WORLD);
/** known papers only. Ghana and the rest of Africa first, then world and industry news */
const PAPERS: Record<string, string> = {
  "myjoyonline.com": "MyJoyOnline", "graphic.com.gh": "Graphic Online", "citinewsroom.com": "Citi Newsroom", "ghanaweb.com": "GhanaWeb", "gna.org.gh": "Ghana News Agency", "thebftonline.com": "Business and Financial Times", "3news.com": "3News", "pulse.com.gh": "Pulse Ghana", "ghanabusinessnews.com": "Ghana Business News", "businessghana.com": "BusinessGhana", "modernghana.com": "Modern Ghana", "asaaseradio.com": "Asaase Radio", "newsghana.com.gh": "News Ghana",
  "punchng.com": "Punch", "premiumtimesng.com": "Premium Times", "guardian.ng": "The Guardian Nigeria", "thisdaylive.com": "ThisDay", "vanguardngr.com": "Vanguard", "dailytrust.com": "Daily Trust", "businessday.ng": "BusinessDay", "nairametrics.com": "Nairametrics", "nation.africa": "Nation", "theeastafrican.co.ke": "The EastAfrican", "businessdailyafrica.com": "Business Daily", "the-star.co.ke": "The Star Kenya", "monitor.co.ug": "Daily Monitor", "dailymaverick.co.za": "Daily Maverick", "engineeringnews.co.za": "Engineering News", "miningweekly.com": "Mining Weekly", "africanews.com": "Africanews", "allafrica.com": "allAfrica",
  "reuters.com": "Reuters", "apnews.com": "AP News", "bbc.com": "BBC", "bbc.co.uk": "BBC", "aljazeera.com": "Al Jazeera", "theguardian.com": "The Guardian", "cnbc.com": "CNBC", "dw.com": "DW", "france24.com": "France 24", "abcnews.go.com": "ABC News", "cbsnews.com": "CBS News", "npr.org": "NPR", "thehindu.com": "The Hindu", "thehindubusinessline.com": "BusinessLine", "economictimes.indiatimes.com": "The Economic Times", "straitstimes.com": "The Straits Times", "channelnewsasia.com": "CNA", "irishtimes.com": "The Irish Times", "rte.ie": "RTE", "gulfnews.com": "Gulf News", "thenationalnews.com": "The National", "arabnews.com": "Arab News", "japantimes.co.jp": "The Japan Times", "koreaherald.com": "The Korea Herald",
  "oilprice.com": "Oilprice", "rigzone.com": "Rigzone", "worldoil.com": "World Oil", "ogj.com": "Oil and Gas Journal", "offshore-mag.com": "Offshore", "offshore-energy.biz": "Offshore Energy", "hydrocarbonprocessing.com": "Hydrocarbon Processing", "chemengonline.com": "Chemical Engineering", "naturalgasintel.com": "Natural Gas Intelligence", "marinelink.com": "MarineLink", "mining.com": "Mining.com", "pv-magazine.com": "pv magazine", "utilitydive.com": "Utility Dive", "constructiondive.com": "Construction Dive", "newcivilengineer.com": "New Civil Engineer", "enr.com": "ENR", "techcrunch.com": "TechCrunch", "theverge.com": "The Verge", "arstechnica.com": "Ars Technica", "zdnet.com": "ZDNET", "timeshighereducation.com": "Times Higher Education", "universityworldnews.com": "University World News",
};
export async function world(field: string, who: string): Promise<Item[]> {
  const q = WORLD[field], re = WORDS[field];
  if (!q || !re) return [];
  // the index asks for at least five seconds between requests, and is often busy
  const end = Date.now() + 30_000;
  for (let go = 0; go < 4 && Date.now() < end; go++) try {
    if (go) await new Promise((r) => setTimeout(r, 7000 + Math.random() * 6000));
    const r = await fetch("https://api.gdeltproject.org/api/v2/doc/doc?" + new URLSearchParams({ query: q + " sourcelang:english", mode: "artlist", maxrecords: "250", timespan: "3d", sort: "datedesc", format: "json" }), { headers: { "user-agent": who }, signal: AbortSignal.timeout(25_000) });
    if (!r.ok) { await r.body?.cancel(); console.log("world news", field, r.status); continue; }
    return pick(await r.text(), field);
  } catch (e) { console.log("world news", field, String(e).slice(0, 80)); }
  return [];
}
export function pick(json: string, field: string): Item[] {
  let a: { url?: string; title?: string; seendate?: string; domain?: string }[] = [];
  // deno-lint-ignore no-control-regex
  try { a = JSON.parse(json.replace(/[\u0000-\u001f]+/g, " ")).articles ?? []; } catch { return []; }
  const o: Item[] = [], seen = new Set<string>();
  for (const x of a) {
    const s = PAPERS[String(x.domain ?? "").replace(/^www\./, "")], t = String(x.title ?? "").replace(/\s+([,.:;!?’”%)])/g, "$1").replace(/([(“‘$£€])\s+/g, "$1").replace(/(\w) ([’'] ?)(s|t|re|ll|ve)\b/g, "$1’$3").replace(/(\w) - (\w)/g, "$1-$2").replace(/\s+[|–-]\s+[^|–-]{2,40}$/, "").replace(/\s+/g, " ").trim();
    const d = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(x.seendate ?? ""), k = t.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
    let u = ""; try { const l = new URL(String(x.url)); if (l.protocol === "https:" || l.protocol === "http:") { l.protocol = "https:"; u = l.href; } } catch { /* not a link */ }
    if (!s || !d || !u || u.length > 400 || t.length < 25 || t.length > 220 || seen.has(k) || !WORDS[field].test(t) || SAD.test(t)) continue;
    seen.add(k); o.push({ t, u, s, d: `${d[1]}-${d[2]}-${d[3]}`, at: `${d[1]}-${d[2]}-${d[3]}T${d[4]}:${d[5]}:${d[6]}Z`, f: [field] });
    if (o.length >= 25) break;
  }
  return o;
}
/** Reads the feeds that have waited longest, a few sites at the same time, and world news for two fields, so each field gets it about every two hours. */
export async function refresh(db: (f: string, a: unknown) => Promise<unknown>, get: (u: string) => Promise<Story[]>, who: string): Promise<string> {
  const due = await db("fc_news_next", { feeds: FEEDS, n: 24 }) as string[], sites = new Map<string, string[]>();
  for (const u of due) { const h = new URL(u).hostname; sites.set(h, [...(sites.get(h) ?? []), u]); }
  let n = 0;
  const add = async (l: Item[]) => { if (l.length) n += Number(await db("fc_news_add", { items: l })) || 0; };
  const run = Math.floor(Date.now() / 9e5) * 2, two = [WORLDS[run % WORLDS.length], WORLDS[(run + 1) % WORLDS.length]];
  await Promise.all([...[...sites.values()].map(async (l) => { for (const u of l) await add(sort(u, await get(u))); }), (async () => { for (const w of two) { const l = await world(w, who); console.log("world news", w, l.length); await add(l); await new Promise((r) => setTimeout(r, 6000)); } })()]);
  return `${due.length} feeds, ${n} stories`;
}

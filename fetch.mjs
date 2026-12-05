// Daily Yahoo Finance pull for the SGX dashboard (runs on GitHub Actions; nothing runs in your browser).
// 1) daily prices (OHLC, adjusted close, volume) for the dashboard universe, global ETF proxies and US names
// 2) fundamentals for SGX-listed names (refreshed when older than 3 days)
import fs from "node:fs";
import YahooFinanceModule from "yahoo-finance2";

const YahooFinance = YahooFinanceModule.default || YahooFinanceModule;
const yf = new YahooFinance({ suppressNotices: ["yahooSurvey", "ripHistorical"] });
const NOVAL = { validateResult: false };

// identifiers in the dashboard's own format (venue:ticker); ysym() maps them to Yahoo symbols
const IDS = ["SGX:D05", "SGX:O39", "SGX:U11", "SGX:S68", "SGX:Z74", "SGX:S63", "SGX:C6L", "SGX:S58", "SGX:BN4", "SGX:J36", "SGX:U96", "SGX:F34", "SGX:C07", "SGX:Y92", "SGX:G13", "SGX:9CI", "SGX:U14", "SGX:C09", "SGX:5E2", "SGX:BS6", "SGX:V03", "SGX:AWX", "SGX:558", "SGX:E28", "SGX:C38U", "SGX:A17U", "SGX:ME8U", "SGX:M44U", "SGX:N2IU", "SGX:J69U", "SGX:BUOU", "SGX:AJBU", "SGX:T82U", "SGX:C2PU", "SGX:G07", "SGX:CJLU", "SGX:H78", "SGX:A7RU", "SGX:NS8U", "SGX:BSL", "SGX:QC7", "SGX:U10", "SGX:S41", "SGX:AIY", "SGX:CC3", "SGX:C52", "SGX:S59", "SGX:D01", "SGX:YF8", "SGX:K71U", "SGX:TQ5", "SGX:W05", "SGX:F17", "SGX:B61", "SGX:H13", "SGX:Z25", "SGX:5UX", "SGX:CLN", "SGX:LJ3", "SGX:H15", "SGX:H02", "SGX:VC2", "SGX:E5H", "SGX:EB5", "SGX:P8Z", "SGX:P34", "SGX:OV8", "SGX:F99", "SGX:Q01", "SGX:S20", "SGX:AP4", "SGX:MZH", "SGX:5DD", "SGX:8AZ", "SGX:BN2", "SGX:S08", "SGX:S61", "SGX:F03", "SGX:H22", "SGX:G92", "SGX:HMN", "SGX:AU8U", "SGX:CY6U", "SGX:JYEU", "SGX:P40U", "SGX:TS0U", "SGX:J85", "SGX:Q5T", "SGX:O5RU", "SGX:DCRU", "SGX:OXMU", "SGX:BTOU", "SGX:CMOU", "SGX:CWBU", "SGX:DHLU", "SGX:CRPU", "SGX:MXNU", "SGX:UD1U", "SGX:ODBU", "SGX:D5IU", "SGX:AW9U", "SGX:M1GU", "SGX:XZL", "SGX:EMI", "SGX:NIO", "SGX:U06", "SGX:544", "SGX:F9D", "SGX:5LY", "SGX:RE4", "SGX:U9E", "SGX:OYY", "SGX:OU8", "SGX:H30", "SGX:T24", "SGX:O10", "SGX:5JS", "SGX:MV4", "SGX:BVA", "SGX:I07", "SGX:S56", "SGX:S85", "SGX:P52", "SGX:E3B", "SGX:QES", "SGX:BHK", "SGX:AGS", "SGX:BEC", "SGX:BMGU", "SGX:L19", "SGX:ER0", "SGX:BQM", "SGX:A30", "SGX:S35", "SGX:5GD", "SGX:M14", "SGX:S7OU", "SGX:S19", "SGX:ADN", "SGX:H18", "SGX:B28", "SGX:DU4", "SGX:1MZ", "SGX:CHZ", "SGX:D03", "SGX:Z59", "SGX:MR7", "SGX:C33", "SGX:J2T", "SGX:F83", "SGX:5IC", "SGX:DM0", "SGX:5CF", "SGX:KUO", "SGX:K75", "SGX:5WH", "SGX:CHJ", "SGX:F13", "SGX:C76", "SGX:5GI", "SGX:AWG", "SGX:BWCU", "SGX:NTDU", "SGX:9A4U", "SGX:1D0", "SGX:8C8U", "SGX:W8W", "SGX:ULG", "SGX:9MT", "SGX:ZQM", "SGX:ITS", "SGX:LCC", "SGX:T6I", "SGX:8YZ", "SGX:5WJ", "SGX:UIBU", "SGX:JCO", "SGX:42R", "SGX:5ML", "SGX:1J5", "SGX:5TP", "SGX:OAJ", "SGX:546", "SGX:SE", "SGX:TCOM", "SGX:GRAB", "SGX:KARO", "SGX:522", "SGX:2588", "SGX:1860", "NYSE:SE", "NasdaqGS:TCOM", "NasdaqGS:GRAB", "NasdaqCM:KARO", "SEHK:522", "SEHK:2588", "SEHK:1860", "ARCA:SPY", "NasdaqGM:ONEQ", "NasdaqGM:QQQ", "ARCA:DIA", "ARCA:IWM", "NasdaqGM:SOXX", "BATS:VIXY", "TSE:1321", "TSE:1306", "SEHK:2800", "SEHK:3033", "SEHK:2846", "KOSE:A069500", "ASX:STW", "SGX:ES3", "NasdaqGM:AAXJ", "NasdaqGM:IEF", "ARCA:UUP", "ARCA:BNO", "ARCA:USO", "ARCA:GLD", "ARCA:CPER", "ARCA:XLK", "ARCA:XLF", "ARCA:XLV", "ARCA:XLY", "ARCA:XLC", "ARCA:XLI", "ARCA:XLP", "ARCA:XLE", "ARCA:XLU", "ARCA:XLRE", "ARCA:XLB", "NasdaqGS:AAPL", "NasdaqGS:MSFT", "NasdaqGS:GOOGL", "NasdaqGS:AMZN", "NasdaqGS:NVDA", "NasdaqGS:META", "NasdaqGS:TSLA", "ARCA:EWS"];
const INDICES = ["^STI", "^GSPC", "^IXIC", "^DJI", "^RUT", "^VIX"];

export function ysym(id) {
  if (id.startsWith("^")) return id;
  const [v, t] = id.split(":");
  if (v === "SGX" || v === "Catalist") return t + ".SI";
  if (v === "SEHK") return t.padStart(4, "0") + ".HK";
  if (v === "TSE") return t + ".T";
  if (v === "KOSE") return t.replace(/^A/, "") + ".KS";
  if (v === "ASX") return t + ".AX";
  return t;
}
const safe = (s) => s.replace(/[^A-Za-z0-9]/g, "_");
const day = (d) => new Date(d).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const START = "2025-10-01"; // ~14 months: 52-week ranges, YTD and 12-month momentum
fs.mkdirSync("data/px", { recursive: true });
fs.mkdirSync("data/fund", { recursive: true });

const summary = { generated_at: new Date().toISOString(), source: "Yahoo Finance via yahoo-finance2", px: {}, fund: {} };
let pxFail = 0;

/* ---------- 1. prices ---------- */
for (const id of [...INDICES, ...IDS]) {
  const sym = ysym(id);
  try {
    const r = await yf.chart(sym, { period1: START, interval: "1d" }, NOVAL);
    const q = (r.quotes || []).filter((x) => x.close != null);
    const csv = ["date,open,high,low,close,adjclose,volume", ...q.map((x) => [day(x.date), x.open ?? "", x.high ?? "", x.low ?? "", x.close, x.adjclose ?? "", x.volume ?? ""].join(","))].join("\n");
    fs.writeFileSync(`data/px/${safe(sym)}.csv`, csv + "\n");
    const meta = { sym, currency: r.meta?.currency || null, name: r.meta?.longName || r.meta?.shortName || null,
      dividends: (r.events?.dividends || []).map((d) => [day(d.date), d.amount]) };
    fs.writeFileSync(`data/px/${safe(sym)}.meta.json`, JSON.stringify(meta) + "\n");
    summary.px[sym] = { rows: q.length, last: q.length ? day(q.at(-1).date) : null };
  } catch (e) { pxFail++; summary.px[sym] = { error: String(e.message || e).slice(0, 200) }; console.log(`FAIL px ${sym}: ${e.message || e}`); }
  await sleep(250);
}
console.log(`prices: ${Object.keys(summary.px).length - pxFail} ok, ${pxFail} failed`);

/* ---------- 2. fundamentals (SGX names only) ---------- */
const fresh = (f) => { try { return Date.now() - fs.statSync(f).mtimeMs < 3 * 864e5; } catch { return false; } };
let fOk = 0, fFail = 0;
for (const id of IDS.filter((x) => x.startsWith("SGX:") || x.startsWith("Catalist:"))) {
  const sym = ysym(id), file = `data/fund/${safe(sym)}.json`;
  if (fresh(file) && !process.env.FORCE_FUNDAMENTALS) continue;
  const out = { sym, fetched_at: new Date().toISOString() };
  const grab = async (k, fn) => { try { out[k] = await fn(); } catch (e) { out[k + "_error"] = String(e.message || e).slice(0, 200); } await sleep(250); };
  await grab("summary", () => yf.quoteSummary(sym, { modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData"] }, NOVAL));
  await grab("annual", () => yf.fundamentalsTimeSeries(sym, { period1: "2019-01-01", type: "annual", module: "all" }, NOVAL));
  await grab("quarterly", () => yf.fundamentalsTimeSeries(sym, { period1: "2024-10-01", type: "quarterly", module: "all" }, NOVAL));
  await grab("trailing", () => yf.fundamentalsTimeSeries(sym, { period1: "2024-10-01", type: "trailing", module: "all" }, NOVAL));
  await grab("divs", async () => { const r = await yf.chart(sym, { period1: "2019-01-01", interval: "1mo", events: "div" }, NOVAL); return (r.events?.dividends || []).map((d) => [day(d.date), d.amount]); });
  const ok = !!(out.summary || out.annual);
  ok ? fOk++ : fFail++;
  summary.fund[sym] = ok ? "ok" : (out.summary_error || out.annual_error || "failed");
  if (ok) fs.writeFileSync(file, JSON.stringify(out) + "\n");
}
console.log(`fundamentals: ${fOk} refreshed, ${fFail} failed`);
fs.writeFileSync("data/_summary.json", JSON.stringify(summary, null, 1) + "\n");
if (pxFail > 60) { console.error(`${pxFail} price downloads failed`); process.exit(1); }

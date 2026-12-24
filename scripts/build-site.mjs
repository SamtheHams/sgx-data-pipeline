// Turns data/*.csv (Yahoo closes) into site/data.js, which the dashboard page reads on open.
// Everything is computed from the CSVs; nothing is estimated. Missing inputs leave a figure out.
import fs from "node:fs";

const DATA = "data", OUT = "site";
const Y = "Yahoo Finance daily closes";
const YURL = "https://finance.yahoo.com/";
const safe = (s) => s.replace(/[^A-Za-z0-9]/g, "_");
const r2 = (x, n = 2) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(n));


/* Bars dated the fetch day are only kept if the market had closed when the data was fetched
   (a run delayed into trading hours would otherwise store intraday prices as a "close"). */
const FETCHED_AT = (() => { try { return JSON.parse(fs.readFileSync(`${DATA}/_summary.json`, "utf8")).generated_at || null; } catch { return null; } })();
function localParts(iso, tz) { const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso)); const g = (t) => f.find((x) => x.type === t).value; return { date: `${g("year")}-${g("month")}-${g("day")}`, mins: (+g("hour") % 24) * 60 + +g("minute") }; }
function openBarDate(sym) {
  if (!FETCHED_AT) return null;
  const sg = sym.endsWith(".SI") || sym === "^STI", us = !/\.[A-Z]{1,2}$/.test(sym);
  const [tz, closeMins] = sg ? ["Asia/Singapore", 17 * 60 + 30] : sym.endsWith(".HK") ? ["Asia/Hong_Kong", 16 * 60 + 30] : sym.endsWith(".T") ? ["Asia/Tokyo", 15 * 60 + 30] : sym.endsWith(".KS") ? ["Asia/Seoul", 16 * 60] : sym.endsWith(".AX") ? ["Australia/Sydney", 16 * 60 + 30] : us ? ["America/New_York", 16 * 60 + 30] : [null, 0];
  if (!tz) return null;
  const p = localParts(FETCHED_AT, tz);
  return p.mins < closeMins ? p.date : null;
}
function csvPath(sym) { const a = `${DATA}/px/${safe(sym)}.csv`, b = `${DATA}/${safe(sym)}.csv`; return fs.existsSync(a) ? a : fs.existsSync(b) ? b : null; }
function load(sym, field = "close") {
  const f = csvPath(sym);
  if (!f) return null;
  const [head, ...lines] = fs.readFileSync(f, "utf8").trim().split("\n");
  const cols = head.split(",");
  const ci = cols.indexOf(field) >= 0 ? cols.indexOf(field) : cols.indexOf("close");
  const m = new Map(), skip = openBarDate(sym);
  for (const l of lines) {
    const p = l.split(",");
    if (skip && p[0] === skip) continue;
    const v = parseFloat(p[ci]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(p[0]) && Number.isFinite(v) && v > 0) m.set(p[0], v);
  }
  return m.size ? m : null;
}
const dates = (m) => [...m.keys()].sort();
const last = (m) => { const d = dates(m); return d.length ? { date: d[d.length - 1], close: m.get(d[d.length - 1]) } : null; };
const prev = (m) => { const d = dates(m); return d.length > 1 ? { date: d[d.length - 2], close: m.get(d[d.length - 2]) } : null; };
const onOrBefore = (m, iso) => { let best = null; for (const d of dates(m)) { if (d <= iso) best = d; else break; } return best ? m.get(best) : null; };
const monthBack = (iso) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); };
const BASE_DATE = "2025-12-31", WEIGHT_DATE = "2026-07-31";

/* ---------- STI weights: FTSE official 31 Jul 2026 (top 11), ES3 fund weights 22 Sep 2026 (14), the rest equal ---------- */
const W = { D05: 28.69, O39: 17.99, U11: 10.01, Z74: 6.27, S68: 3.81, BN4: 3.1, C38U: 3.02, J36: 3.01, S63: 2.89, C6L: 2.29, BS6: 2.2,
  S58: 0.63, U96: 0.98, F34: 1.19, G13: 0.66, "9CI": 1.11, U14: 0.73, C09: 0.66, "5E2": 0.86, V03: 0.82, A17U: 1.78, ME8U: 0.74, M44U: 0.69, AJBU: 0.87, H78: 1.98 };
const REST = ["N2IU", "J69U", "BUOU", "Y92", "D01"];
const restW = (100 - Object.values(W).reduce((a, b) => a + b, 0)) / REST.length;
REST.forEach((t) => (W[t] = restW));
const USD = new Set(["J36", "H78", "D01"]);
const SECTORS = {
  Banks: ["D05", "O39", "U11"], "Financial services": ["S68"], Telecoms: ["Z74"],
  Industrials: ["BN4", "J36", "S63", "BS6", "5E2"], Transport: ["C6L", "S58"], Utilities: ["U96"],
  Consumer: ["Y92", "G13", "D01", "F34"], "Real estate (developers)": ["H78", "9CI", "U14", "C09"],
  REITs: ["C38U", "A17U", "N2IU", "M44U", "J69U", "ME8U", "AJBU", "BUOU"], Technology: ["V03"],
};
const ALL = Object.keys(W);

/* ---------- load ---------- */
const sti = load("^STI");
// Optional verified closes for days Yahoo's ^STI series has not caught up yet (date,close,source)
if (sti && fs.existsSync(`${DATA}/sti_extra.csv`)) for (const ln of fs.readFileSync(`${DATA}/sti_extra.csv`, "utf8").trim().split("\n").slice(1)) {
  const [d, c] = ln.split(","); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && +c > 0 && !sti.has(d)) sti.set(d, +c);
}
if (!sti || !sti.has(BASE_DATE)) { console.error("^STI history (from 31 Dec 2025) is missing; site not built"); process.exit(1); }
const px = {}; const missing = [];
for (const t of ALL) { const m = load(`${t}.SI`); if (m && m.has(BASE_DATE)) px[t] = m; else missing.push(t); }
const cal = dates(sti).filter((d) => d >= BASE_DATE);
const ff = {}; // forward-filled closes on the STI calendar
for (const t of Object.keys(px)) { let lastV = null; ff[t] = cal.map((d) => (px[t].has(d) ? (lastV = px[t].get(d)) : lastV)); }
const wIdx = cal.findIndex((d) => d >= WEIGHT_DATE);
const hold = {}; // shares held so that weights equal W on 31 Jul
for (const t of Object.keys(ff)) { const p = ff[t][wIdx]; if (p) hold[t] = W[t] / p; }

function basket(names) {
  const use = names.filter((t) => hold[t] != null);
  if (!use.length) return null;
  const val = cal.map((_, i) => use.reduce((s, t) => s + hold[t] * ff[t][i], 0));
  return val.map((v) => r2((v / val[0]) * 100, 3));
}
const levels = { STI: cal.map((d) => r2((sti.get(d) / sti.get(BASE_DATE)) * 100, 3)) };
levels["STI ex-banks"] = basket(ALL.filter((t) => !SECTORS.Banks.includes(t)));
const names = { STI: ALL, "STI ex-banks": ALL.filter((t) => !SECTORS.Banks.includes(t)) };
for (const [s, ts] of Object.entries(SECTORS)) { const b = basket(ts); if (b) { levels[s] = b; names[s] = ts.filter((t) => hold[t] != null); } }

/* ---------- STI doc: latest close, history, YTD base, bank share ---------- */
const stiLast = last(sti), stiPrev = prev(sti), stiBase = sti.get(BASE_DATE);
const stiYtd = (stiLast.close / stiBase - 1) * 100;
const decVal = Object.fromEntries(Object.keys(hold).map((t) => [t, hold[t] * px[t].get(BASE_DATE)]));
const decTot = Object.values(decVal).reduce((a, b) => a + b, 0);
const wDec = (t) => (decVal[t] / decTot) * 100;
const END = cal.length - 1; // all YTD figures are measured to the STI's latest close date
const retOf = (t) => (ff[t][END] / px[t].get(BASE_DATE) - 1) * 100;
const basketYtd = Object.keys(hold).reduce((s, t) => s + (wDec(t) * retOf(t)) / 100, 0);
let bankShare = null;
if (SECTORS.Banks.every((t) => hold[t] != null) && Math.abs(stiYtd) >= 0.5) {
  const banks = SECTORS.Banks.map((t) => { const l = { date: cal[END], close: ff[t][END] }; const ret = retOf(t); return { t, close: r2(l.close, 3), ret: r2(ret, 1), w_dec: r2(wDec(t), 1), pp: r2((wDec(t) * ret) / 100), src: `${Y}, ${l.date}` }; });
  const bankPp = banks.reduce((s, b) => s + (wDec(b.t) * retOf(b.t)) / 100, 0);
  const shares = [bankPp / stiYtd * 100, bankPp / basketYtd * 100].filter(Number.isFinite);
  bankShare = { date: stiLast.date, share: r2(bankPp / stiYtd * 100, 1), lo: r2(Math.min(...shares), 1), hi: r2(Math.max(...shares), 1),
    bank_pp: r2(bankPp), sti_ytd: r2(stiYtd), bank_pts: Math.round((bankPp / 100) * stiBase), sti_pts: Math.round(stiLast.close - stiBase), others_pp: r2(stiYtd - bankPp), banks,
    method: `31 Dec 2025 weights are FTSE's 31 Jul 2026 weights (ES3 fund weights for 14 names, the rest equal) rolled back with Yahoo closes. Bank contribution = 31 Dec weight × YTD price change. Share = bank contribution ÷ official STI YTD (${r2(stiLast.close)} vs ${r2(stiBase)}). Range: official STI YTD vs the rebuilt basket's YTD (${r2(basketYtd)}%). Price return.`,
    sources: `${Y} (^STI, D05.SI, O39.SI, U11.SI), via the GitHub Actions pipeline.` };
}
const stiDoc = {
  latest: { close: r2(stiLast.close), date: stiLast.date, source: `${Y} (^STI)`, url: "https://finance.yahoo.com/quote/%5ESTI/history/" },
  history: cal.slice(-80).map((d) => ({ date: d, close: r2(sti.get(d)), source: `${Y} (^STI)` })),
  ytd_base: { close: r2(stiBase), date: BASE_DATE, source: `${Y} (^STI)`, url: "https://finance.yahoo.com/quote/%5ESTI/history/" },
  ...(bankShare ? { bank_share: bankShare } : {}),
};

/* ---------- US doc ---------- */
const ETF = ["XLK", "XLF", "XLV", "XLY", "XLC", "XLI", "XLP", "XLE", "XLU", "XLRE", "XLB"], MAG7 = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA"];
function usRows(list) {
  let asof = null;
  const rows = list.map((t) => {
    const c = load(t), a = load(t, "adjclose");
    if (!c || !a || !a.has(BASE_DATE)) return null;
    const l = last(c), la = last(a); asof = !asof || l.date > asof ? l.date : asof;
    const m1base = onOrBefore(a, monthBack(la.date));
    return { t, price: r2(l.close), ytd: r2((la.close / a.get(BASE_DATE) - 1) * 100, 1), m1: m1base ? r2((la.close / m1base - 1) * 100, 1) : null };
  }).filter(Boolean).sort((x, y) => y.ytd - x.ytd);
  return { rows, asof };
}
const usDoc = {};
const spx = load("^GSPC");
if (spx && spx.has(BASE_DATE)) {
  const l = last(spx);
  usDoc.spx = { date: l.date, close: r2(l.close), base: r2(spx.get(BASE_DATE)), ytd: r2((l.close / spx.get(BASE_DATE) - 1) * 100), src: `${Y} (^GSPC)` };
  usDoc.spx_closes = dates(spx).filter((d) => d >= BASE_DATE).map((d) => ({ date: d, close: r2(spx.get(d)), src: `${Y} (^GSPC)` }));
}
const sec = usRows(ETF), mag = usRows(MAG7);
if (sec.rows.length) usDoc.sectors = { date: sec.asof, rows: sec.rows, basis: "total return incl. dividends (Yahoo adjusted close)", src: `${Y} (SPDR sector ETFs)`, url: YURL };
if (mag.rows.length) usDoc.mag7 = { date: mag.asof, rows: mag.rows, basis: "total return incl. dividends (Yahoo adjusted close)", src: Y, url: YURL, note: "" };

/* ---------- history doc for the Indices & Sectors charts ---------- */
const spy = load("SPY");
const histDoc = {
  asof: cal[cal.length - 1], dates: cal, levels, names,
  spy: spy ? dates(spy).filter((d) => d >= BASE_DATE).map((d) => [d, r2(spy.get(d))]) : [],
  method: `Official STI from ^STI. Sector and ex-banks lines are buy-and-hold baskets at STI weights (FTSE official 31 Jul 2026 for the top 11, ES3 fund weights 22 Sep 2026 for 14 more, the rest equal), daily from 31 Dec 2025, rebased to 100. Price return.${missing.length ? ` No Yahoo history for: ${missing.join(", ")}.` : ""}`,
  sources: `${Y} for the STI, all constituents and SPY, fetched by the GitHub Actions pipeline.`,
};

/* ---------- page figures (prices, daily change, YTD) ---------- */
const base = {};
const lvl = (key, m, label) => { if (!m) return; const l = last(m), p = prev(m); base[key] = { v: r2(l.close), asOf: `${fmt(l.date)} close` }; if (p) base[key + ".chg"] = { v: r2((l.close / p.close - 1) * 100), asOf: fmt(l.date) }; };
function fmt(iso) { const [y, mo, d] = iso.split("-"); return `${+d} ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+mo - 1]} ${y}`; }
{ const l = last(sti), p = prev(sti);
  base["sti.close"] = { v: r2(l.close), asOf: `${fmt(l.date)} close` };
  if (p) { base["sti.chg"] = { v: r2((l.close / p.close - 1) * 100), asOf: fmt(l.date) }; base["sti.prev"] = { v: r2(p.close), asOf: `${fmt(p.date)} close` }; }
  base["sti.ytd"] = { v: r2(stiYtd, 1), asOf: `${fmt(l.date)} vs 31 Dec 2025 (${r2(stiBase)})`, st: "derived" }; }
lvl("spx", spx); lvl("ixic", load("^IXIC")); lvl("dji", load("^DJI")); lvl("rut", load("^RUT")); lvl("vix", load("^VIX"));
for (const t of Object.keys(px)) {
  const l = last(px[t]), p = prev(px[t]);
  base["px:" + t] = { v: r2(l.close, 3), asOf: `${fmt(l.date)} close${USD.has(t) ? " (US$)" : ""}` };
  if (p) base["d1:" + t] = { v: r2((l.close / p.close - 1) * 100), asOf: `${fmt(l.date)} vs ${fmt(p.date)}` };
  base["ytd:" + t] = { v: r2((l.close / px[t].get(BASE_DATE) - 1) * 100, 1), asOf: `${fmt(l.date)} vs 31 Dec 2025, price return`, st: "derived", note: "Excludes dividends" };
}


/* ---------- full price + fundamentals file for every panel (replaces the S&P connector) ---------- */
const EPOCH = Date.UTC(2025, 0, 1);
const dnum = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - EPOCH) / 864e5);
const rr = (x) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(7));
const PX = {};
let latestSg = null;
const pxDir = `${DATA}/px`;
if (fs.existsSync(pxDir)) for (const file of fs.readdirSync(pxDir).filter((f) => f.endsWith(".csv"))) {
  const [head, ...lines] = fs.readFileSync(`${pxDir}/${file}`, "utf8").trim().split("\n");
  const cols = head.split(","), ix = (k) => cols.indexOf(k);
  const metaF = `${pxDir}/${file.replace(/\.csv$/, ".meta.json")}`;
  const meta = fs.existsSync(metaF) ? JSON.parse(fs.readFileSync(metaF, "utf8")) : {};
  const sym = meta.sym || file.replace(/\.csv$/, "");
  const o = { ccy: meta.currency || null, name: meta.name && meta.name !== sym ? meta.name : null, d: [], o: [], h: [], l: [], c: [], a: [], v: [] };
  const skipD = openBarDate(sym);
  for (const ln of lines) {
    const p = ln.split(","), c = parseFloat(p[ix("close")]);
    if (skipD && p[0] === skipD) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p[0]) || !(c > 0)) continue;
    const num = (k) => { const v = parseFloat(p[ix(k)]); return Number.isFinite(v) ? v : null; };
    const adj = num("adjclose");
    o.d.push(dnum(p[0])); o.o.push(rr(num("open"))); o.h.push(rr(num("high"))); o.l.push(rr(num("low"))); o.c.push(rr(c));
    o.a.push(adj ? +(adj / c).toFixed(5) : 1); o.v.push(num("volume"));
  }
  if (!o.d.length) continue;
  PX[sym] = o;
  if (sym.endsWith(".SI")) { const ld = o.d[o.d.length - 1]; if (latestSg == null || ld > latestSg) latestSg = ld; }
}

/* fundamentals: Yahoo time series → the line items the Rankings page scores */
const F = {};
const fundDir = `${DATA}/fund`;
const tsDate = (x) => { if (x == null) return null; if (typeof x === "number") return new Date((x < 1e11 ? x * 1000 : x)).toISOString().slice(0, 10); const d = new Date(x); return isNaN(d) ? null : d.toISOString().slice(0, 10); };
const raw = (x) => (x && typeof x === "object" && "raw" in x ? x.raw : x);
const MAP = { net_income: ["netIncome", "netIncomeCommonStockholders"], total_revenue: ["totalRevenue", "operatingRevenue"], ebit: ["EBIT"], ebitda: ["EBITDA", "normalizedEBITDA"],
  interest_expense: ["interestExpense"], cash_from_operations: ["operatingCashFlow", "cashFlowFromContinuingOperatingActivities"], capital_expenditure: ["capitalExpenditure"],
  diluted_eps: ["dilutedEPS"], total_common_equity: ["commonStockEquity", "stockholdersEquity"], total_debt: ["totalDebt"], cash_and_equivalents: ["cashAndCashEquivalents"], total_assets: ["totalAssets"] };
function series(rows, item, months) {
  const keys = MAP[item]; if (!keys || !Array.isArray(rows)) return [];
  return rows.map((r) => { const e = tsDate(r.date); let v = null; for (const k of keys) { const x = raw(r[k]); if (Number.isFinite(x)) { v = x; break; } } return e && v != null ? { e, m: months, v, k: months === 12 ? "FY" + e.slice(0, 4) : e } : null; })
    .filter(Boolean).sort((a, b) => (a.e < b.e ? -1 : 1));
}
if (fs.existsSync(fundDir)) for (const file of fs.readdirSync(fundDir).filter((f) => f.endsWith(".json"))) {
  let j; try { j = JSON.parse(fs.readFileSync(`${fundDir}/${file}`, "utf8")); } catch { continue; }
  const sym = j.sym; if (!sym) continue;
  const S = j.summary || {}, pr = S.price || {}, ks = S.defaultKeyStatistics || {}, fd = S.financialData || {}, sd = S.summaryDetail || {};
  const pxCcy = pr.currency || PX[sym]?.ccy || null, ccy = fd.financialCurrency || pxCcy;
  const rec = { ccy, pxCcy, date: (j.fetched_at || "").slice(0, 10), mcap: raw(pr.marketCap) ?? raw(sd.marketCap) ?? null, ev: raw(ks.enterpriseValue) ?? null, ltm: {}, qtr: {}, ann: {} };
  const tEnd = (Array.isArray(j.trailing) ? j.trailing : []).map((r) => tsDate(r.date)).filter(Boolean).sort().pop();
  for (const item of ["net_income", "total_revenue", "ebit", "ebitda", "interest_expense", "cash_from_operations", "capital_expenditure"]) { const s = series(j.trailing, item, 12).filter((x) => x.e === tEnd); if (s.length) rec.ltm[item] = s.slice(-1).map((x) => ({ ...x, k: "LTM " + x.e })); }
  for (const item of ["total_common_equity", "total_debt", "cash_and_equivalents", "total_assets"]) { const s = series(j.quarterly, item, 3); if (s.length) rec.qtr[item] = s.slice(-2); else { const a = series(j.annual, item, 12); if (a.length) rec.qtr[item] = a.slice(-1); } }
  for (const item of ["total_revenue", "diluted_eps", "net_income", "cash_from_operations", "capital_expenditure"]) { const s = series(j.annual, item, 12); if (s.length) rec.ann[item] = s.slice(-5); }
  // dividends per share from paid dividends: trailing 12 months, and per calendar year
  const divs = (Array.isArray(j.divs) ? j.divs : []).filter((d) => Array.isArray(d) && Number.isFinite(d[1]));
  if (divs.length) {
    const asof = PX[sym] ? new Date(EPOCH + PX[sym].d[PX[sym].d.length - 1] * 864e5).toISOString().slice(0, 10) : rec.date;
    const from = new Date(Date.parse(asof) - 365 * 864e5).toISOString().slice(0, 10);
    const ltm = divs.filter((d) => d[0] > from && d[0] <= asof).reduce((a, d) => a + d[1], 0);
    rec.ltm.dividends_per_share = [{ e: asof, m: 12, v: +ltm.toFixed(6), k: asof }];
    const byYear = {}; divs.forEach((d) => { const y = d[0].slice(0, 4); byYear[y] = (byYear[y] || 0) + d[1]; });
    const lastFull = String(+asof.slice(0, 4) - 1);
    rec.ann.dividends_per_share = Object.keys(byYear).filter((y) => y <= lastFull).sort().slice(-5).map((y) => ({ e: `${y}-12-31`, m: 12, v: +byYear[y].toFixed(6), k: "FY" + y }));
  }
  F[sym] = rec;
}


/* ---------- market map: every dashboard name and sector, at the latest close ---------- */
const UNI_SECTOR = {"D05": "Financials", "O39": "Financials", "U11": "Financials", "S68": "Financials", "Z74": "Telecommunications", "S63": "Industrials", "C6L": "Transport & Aviation", "S58": "Transport & Aviation", "BN4": "Conglomerates", "J36": "Conglomerates", "U96": "Utilities", "F34": "Consumer", "C07": "Consumer", "Y92": "Consumer", "G13": "Consumer", "9CI": "Property", "U14": "Property", "C09": "Property", "5E2": "Marine & Offshore", "BS6": "Shipping", "V03": "Technology", "AWX": "Semiconductors", "558": "Semiconductors", "E28": "Semiconductors", "C38U": "REITs", "A17U": "REITs", "ME8U": "REITs", "M44U": "REITs", "N2IU": "REITs", "J69U": "REITs", "BUOU": "REITs", "AJBU": "REITs", "T82U": "REITs", "C2PU": "REITs"};
const USD_SGD = 1.281; // Wise mid-market 26 Oct 2026; used only to weight US$-quoted names
{
  const dec = dnum(BASE_DATE), agg = {};
  for (const [t, sector] of Object.entries(UNI_SECTOR)) {
    const s = PX[t + ".SI"]; if (!s || s.d.length < 2) continue;
    const n = s.d.length - 1, last = s.c[n], prev = s.c[n - 1], date = new Date(EPOCH + s.d[n] * 864e5).toISOString().slice(0, 10);
    const di = s.d.indexOf(dec), p0 = di >= 0 ? s.c[di] : null;
    const usd = (s.ccy || "") === "USD";
    base["px:" + t] = { v: rr(last), asOf: `${fmt(date)} close${usd ? " (US$)" : ""}` };
    base["d1:" + t] = { v: r2((last / prev - 1) * 100), asOf: `${fmt(date)} vs ${fmt(new Date(EPOCH + s.d[n - 1] * 864e5).toISOString().slice(0, 10))}` };
    if (p0) base["ytd:" + t] = { v: r2((last / p0 - 1) * 100, 1), asOf: `${fmt(date)} vs 31 Dec 2025, price return`, st: "derived", note: "Excludes dividends" };
    const f = F[t + ".SI"]; let mc = f && f.mcap ? f.mcap * ((f.pxCcy || s.ccy) === "USD" ? USD_SGD : 1) : null;
    const others = Object.entries(UNI_SECTOR).filter(([x, sec]) => sec === sector && x !== t && F[x + ".SI"]?.mcap && PX[x + ".SI"]);
    if (!mc) { if (others.length) continue; mc = 1; } // single-name sector without a market cap: its own return
    const a = agg[sector] || (agg[sector] = { w1: 0, s1: 0, wy: 0, sy: 0, names: [], date });
    const r1 = last / prev - 1, wPrev = mc / (1 + r1);
    a.w1 += wPrev; a.s1 += wPrev * r1; a.names.push(t); if (date > a.date) a.date = date;
    if (p0) { const ry = last / p0 - 1, wDec = mc / (1 + ry); a.wy += wDec; a.sy += wDec * ry; }
  }
  for (const [sector, a] of Object.entries(agg)) {
    const note = `Not an official sector index. Names: ${a.names.join(", ")}`;
    if (a.w1) base["sec1d:" + sector] = { v: r2((a.s1 / a.w1) * 100), asOf: `${fmt(a.date)}; mkt-cap weighted over dashboard names`, st: "derived", note };
    if (a.wy) base["secytd:" + sector] = { v: r2((a.sy / a.wy) * 100, 1), asOf: `YTD to ${fmt(a.date)}; mkt-cap weighted over dashboard names`, st: "derived", note };
  }
}
const out = { generated_at: new Date().toISOString(), asof: latestSg != null ? new Date(EPOCH + latestSg * 864e5).toISOString().slice(0, 10) : cal[cal.length - 1],
  docs: { "market/sti": stiDoc, "market/us": usDoc, "market/hist": histDoc }, base, px: PX, f: F };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/data.json`, JSON.stringify(out));
const ver = Date.now().toString(36);
const inline = `<script>window.__SGX_BUILD__ = "${ver}"; window.__SGX_DATA__ = ${JSON.stringify({ base })};</script>`;
let html = fs.readFileSync("site-src/index.html", "utf8");
html = html.replace(/<script>window\.__SGX_BUILD__[\s\S]*?<\/script>|<script src="data\.js[^"]*"><\/script>/, "").replace("<!--SGX_DATA-->", "");
const at = html.indexOf("<script>(()=>");
html = html.slice(0, at) + inline + html.slice(at);
fs.writeFileSync(`${OUT}/index.html`, html);
console.log(`STI ${stiLast.date} ${stiLast.close}; ${Object.keys(px).length}/30 STI stocks; ${Object.keys(PX).length} price series; ${Object.keys(F).length} with fundamentals; data.json ${(JSON.stringify(out).length / 1e6).toFixed(2)} MB`);

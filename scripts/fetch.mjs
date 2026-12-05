// Pulls daily closes from Yahoo Finance (via yahoo-finance2) and writes one CSV per ticker to data/.
import fs from "node:fs";
import YahooFinanceModule from "yahoo-finance2";

const YahooFinance = YahooFinanceModule.default || YahooFinanceModule;
const yahooFinance = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

const START = process.env.START_DATE || "2025-12-31";

// STI index + 30 constituents (SGX tickers carry the .SI suffix on Yahoo)
const SG = ["^STI",
  "D05.SI","O39.SI","U11.SI","Z74.SI","S68.SI","BN4.SI","C38U.SI","J36.SI","S63.SI","C6L.SI",
  "BS6.SI","S58.SI","U96.SI","F34.SI","G13.SI","9CI.SI","U14.SI","C09.SI","5E2.SI","V03.SI",
  "A17U.SI","ME8U.SI","M44U.SI","AJBU.SI","H78.SI","N2IU.SI","J69U.SI","BUOU.SI","Y92.SI","D01.SI"];
// US: S&P 500, SPY, 11 SPDR sector ETFs, Magnificent 7
const US = ["^GSPC","SPY","XLK","XLF","XLV","XLY","XLC","XLI","XLP","XLE","XLU","XLRE","XLB",
  "AAPL","MSFT","NVDA","GOOGL","AMZN","META","TSLA"];

const safe = (s) => s.replace(/[^A-Za-z0-9]/g, "_");
const day = (d) => new Date(d).toISOString().slice(0, 10);
const summary = { generated_at: new Date().toISOString(), start: START, source: "Yahoo Finance via yahoo-finance2", tickers: {} };
let failures = 0;
fs.mkdirSync("data", { recursive: true });

for (const sym of [...SG, ...US]) {
  try {
    const r = await yahooFinance.chart(sym, { period1: START, interval: "1d" });
    const rows = (r.quotes || []).filter((q) => q.close != null);
    const csv = ["date,close,adjclose,volume", ...rows.map((q) =>
      [day(q.date), q.close, q.adjclose ?? "", q.volume ?? ""].join(","))].join("\n");
    fs.writeFileSync(`data/${safe(sym)}.csv`, csv + "\n");
    const last = rows.at(-1);
    summary.tickers[sym] = { rows: rows.length, last_date: last ? day(last.date) : null, last_close: last?.close ?? null };
    console.log(`ok   ${sym.padEnd(9)} ${rows.length} rows, last ${summary.tickers[sym].last_date} ${last?.close}`);
  } catch (e) {
    failures++;
    summary.tickers[sym] = { error: String(e.message || e) };
    console.log(`FAIL ${sym}: ${e.message || e}`);
  }
  await new Promise((r) => setTimeout(r, 400));
}
fs.writeFileSync("data/_summary.json", JSON.stringify(summary, null, 2) + "\n");
if (failures > 10) { console.error(`${failures} tickers failed`); process.exit(1); }

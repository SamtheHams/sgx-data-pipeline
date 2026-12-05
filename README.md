# SGX data pipeline

Daily closes for the STI, its 30 constituents, the S&P 500, SPY, the 11 SPDR sector ETFs and the Magnificent 7,
from Yahoo Finance via the unofficial `yahoo-finance2` library. Runs on GitHub Actions after the SGX and US closes,
and on demand from the Actions tab. Output: `data/<ticker>.csv` (date, close, adjclose, volume) and `data/_summary.json`.

For internal analysis only: Yahoo's terms prohibit redistributing its data.

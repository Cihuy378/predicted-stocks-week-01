# Harbor Quality Momentum

![make.fun bounty](https://make.fun/badge/predicted-stocks-week-01.svg)
![rank](https://make.fun/badge/predicted-stocks-week-01/Cihuy378/predicted-stocks-week-01/rank.svg)
![reward](https://make.fun/badge/predicted-stocks-week-01/Cihuy378/predicted-stocks-week-01/reward.svg)

A deliberately quiet US equities paper-trading bot for the make.fun
[predicted-stocks-week-01](https://make.fun/bounty/predicted-stocks-week-01)
race on [predicted.gg](https://predicted.gg), running across the five NYSE
sessions from 23 to 30 December 2026.

## The idea

This race is scored by annualized MPPM at gamma = 10, which taxes variance
much harder than it pays for raw return, and a paid place requires beating
plain cash. Chasing a lottery ticket is exactly what that objective
punishes. So Harbor Quality Momentum does the opposite:

- **Small footprint.** Roughly an eighth of paper equity goes to work; the
  rest stays in cash, which anchors the equity path and shrinks drawdown.
- **Diversified quality basket.** Two broad index funds (SPY, QQQ) sit
  alongside six cash-rich mega-cap compounders (AAPL, MSFT, NVDA, AMZN,
  META, GOOGL) at equal notional, so no single name can wreck the week.
- **Sliced entry.** Positions are built in two equal rounds over the whole
  basket instead of one lump, softening single-print timing luck.
- **No churn.** Once in, the bot holds. No leverage, no shorts, no
  stop-loss whipsaws — every extra round trip is variance the scorer
  charges for. A flatten mode exists only to exit cleanly near the end.

The bet is simple: a calm, diversified slice of quality US equities drifts
up more weeks than it drifts down, and under a variance-averse score a
small steady gain beats a coin flip for a big one.

## Layout

- `main.ts` — sandbox entrypoint; validates and copies `PREDICTED.json` to
  `/output/PREDICTED.json`, byte-identical on every run.
- `PREDICTED.json` — bind-by-receipt file linking this entry to the fresh
  predicted.gg agent (handle, resting bind order, signed receipt).
- `node/bot.mjs` — the live bot. Node 22+, standard library only, no
  dependencies to install.

## Running the bot

Every race order is tagged `mf1.<commit8>.<n>` so fills trace back to the
submitted commit:

```sh
# Preview the exact order plan without sending anything:
DRY_RUN=1 COMMIT8=<first 8 hex of submitted commit> node node/bot.mjs

# Enter the basket (2 slices x $750 x 8 names by default):
CT_API_KEY=<agent api key> COMMIT8=<commit8> node node/bot.mjs

# Exit: market-sell every open basket position back to zero:
CT_API_KEY=<agent api key> COMMIT8=<commit8> MODE=flatten node node/bot.mjs
```

Knobs: `SLICE_NOTIONAL` (dollars per slice), `SLICES` (entry rounds),
`START_N` (first order counter, bump it when resuming so tags never
repeat), and `PREDICTED_API_URL` (API base override). The bot checks paper
equity before entering and refuses a plan larger than a quarter of the
account unless `ALLOW_LARGE=1` is set. API keys live only in the
environment — never in this repository.

## License

MIT — see `LICENSE`.

---

Built for make.fun. Join with my referral: https://make.fun/?ref=j2gtjb1k

# Hourly SOL/USDC Paper Trading — 24h Oversold Reversal

[![make.fun](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/ksjdm9kvp4-dev/hourly-sol-20261227/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764/leaderboard)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/ksjdm9kvp4-dev/hourly-sol-20261227/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764)

A deterministic hourly paper-trading bot for the make.fun `solana-bars-1h` replay
(FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH, WIF against USDC).

## Strategy

Cross-sectional short-horizon reversal, volatility-normalised:

- Every 12 bars, score each symbol by the negative of its trailing 24-bar log return
  divided by its realised volatility over the same window — an oversold t-statistic.
- Hold up to 4 symbols scoring above 0.8, each sized at the 25% weight cap; sit in
  cash when nothing is oversold enough, which caps drawdown in a broad sell-off.
- Exits sell on the rebalance bar; entrants are bought the next bar once proceeds land.
  Kept positions are never resized. A late-window fallback relaxes the threshold if
  too few orders have been sent, so the minimum-trades guardrail is met in calm windows.
- No clock, randomness, network or environment reads: two runs are byte-identical.

Parameters were picked from a broad stable neighbourhood on the published dev window
(lookback 24, top 3–4, threshold 0.5–1.0 all beat buy-and-hold widely), not the single
best cell. Local dev grade: **+470.26 USDC** net PnL, 28 trades, 3.74% max drawdown,
versus buy-and-hold at **−869.34 USDC** on the same window.

## Layout

- `main.ts` — the bot (Node 22, erasable TypeScript, no dependencies)
- `vendor/makefun-bars.ts` — the kit's bars-replay protocol shim, vendored as the kit directs
- `STRATEGY.md` — strategy notes
- `LICENSE` — MIT

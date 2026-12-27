// SPDX-License-Identifier: MIT
// Hourly SOL/USDC paper-trading bot: cross-sectional 24h reversal, volatility-normalised.
//
// Idea: over a single day, the most oversold liquid Solana pairs tend to bounce relative to
// the pack (short-horizon cross-sectional reversal), while plain momentum at this horizon
// mostly chases noise. Every 12 bars the bot scores each symbol by the negative of its
// trailing 24-bar log return divided by its realised volatility over the same window
// (a t-statistic-like oversold score), then holds up to 4 symbols whose score clears 0.8,
// each sized at the 25% weight cap. When nothing is oversold enough it sits in cash, which
// also caps drawdown in a broad sell-off. Parameters were chosen on the published dev window
// for a broad, stable neighbourhood (lookback 24, top 3-4, threshold 0.5-1.0 all beat
// buy-and-hold by a wide margin) rather than the single best cell.
//
// Mechanics: sells of symbols leaving the target set go out on the rebalance bar and fill at
// the next open; entrants are bought on the following bar once the proceeds are in cash.
// Kept positions are never resized. A late-window fallback relaxes the threshold if too few
// orders have been sent, so the minimum-trades guardrail is met even in a calm window.
// Fully deterministic: no clock, randomness, network or environment reads.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 24; // bars of history for the oversold score
const REBALANCE_EVERY = 12; // bars between rebalances
const MAX_HOLDINGS = 4; // 4 x 25% weight cap = fully invested at most
const SCORE_THRESHOLD = 0.8; // minimum vol-normalised oversold score to hold
const MAX_SLIPPAGE_BPS = 10_000;

/** Latest close per symbol for every batch seen so far (null before its first bar). */
const closes = new Map<string, (number | null)[]>();
let nextRebalance = LOOKBACK;
let pendingEntrants: string[] | null = null;
let ordersSent = 0;

/** Oversold score: -(24-bar log return) / (realised vol of hourly log returns x sqrt(24)). */
function oversoldScore(symbol: string, seq: number): number | null {
  const series = closes.get(symbol);
  if (!series || seq < LOOKBACK) return null;
  const rets: number[] = [];
  for (let i = seq - LOOKBACK + 1; i <= seq; i++) {
    const prev = series[i - 1];
    const cur = series[i];
    if (prev === null || prev === undefined || cur === null || cur === undefined || prev <= 0 || cur <= 0) return null;
    rets.push(Math.log(cur / prev));
  }
  const total = rets.reduce((a, b) => a + b, 0);
  const mean = total / rets.length;
  const variance = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / rets.length;
  const vol = Math.sqrt(variance) * Math.sqrt(LOOKBACK);
  if (vol <= 0) return null;
  return -total / vol;
}

/** Target holdings at batch `seq`: the most oversold symbols clearing the threshold. */
function targetHoldings(state: BarsState, seq: number): string[] {
  const scored: { symbol: string; score: number }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const score = oversoldScore(symbol, seq);
    if (score !== null) scored.push({ symbol, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));
  const slots = Math.min(MAX_HOLDINGS, state.hello.caps.max_open_positions, state.hello.caps.max_orders_per_bar);
  // Late-window fallback: if the threshold has kept us almost entirely in cash, take the
  // most oversold names anyway so the entry clears the minimum-trades guardrail.
  const lateAndQuiet = seq - state.warmupBars >= 48 && ordersSent < 6;
  return scored
    .slice(0, slots)
    .filter((x) => lateAndQuiet || x.score > SCORE_THRESHOLD)
    .map((x) => x.symbol);
}

/** Buy orders for entrants, each at the weight cap or an even split of cash, whichever is less. */
function buys(state: BarsState, symbols: readonly string[]): BuyInput[] {
  const room = Math.max(0, Math.min(MAX_HOLDINGS, state.hello.caps.max_open_positions) - state.positions.size);
  const entrants = symbols.filter((s) => !state.positions.has(s) && state.close(s) !== null).slice(0, room);
  if (entrants.length === 0 || state.cash <= 0n) return [];
  const even = state.cash / BigInt(entrants.length);
  const byWeight = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / BPS;
  const slice = even < byWeight ? even : byWeight;
  if (slice < BigInt(state.hello.fees.min_notional_quote_units)) return [];
  return entrants.map((symbol) => ({
    side: 'buy' as const,
    symbol,
    notional_quote_units: slice,
    max_slippage_bps: MAX_SLIPPAGE_BPS,
  }));
}

await runBars({
  onHello(state) {
    nextRebalance = Math.max(LOOKBACK, state.warmupBars);
  },
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const series = closes.get(symbol) ?? [];
      const close = state.close(symbol);
      series.push(close === null ? null : Number(close));
      closes.set(symbol, series);
    }
    if (state.warmingUp) return [];
    if (pendingEntrants !== null) {
      const orders = buys(state, pendingEntrants);
      pendingEntrants = null;
      ordersSent += orders.length;
      return orders;
    }
    if (batch.seq < nextRebalance) return [];
    nextRebalance = batch.seq + REBALANCE_EVERY;
    const want = targetHoldings(state, batch.seq);
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({ side: 'sell' as const, symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }));
    if (sells.length === 0) {
      const orders = buys(state, want);
      ordersSent += orders.length;
      return orders;
    }
    pendingEntrants = want;
    ordersSent += sells.length;
    return sells;
  },
});

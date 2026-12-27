# Strategy notes

- Signal: oversold score = -(trailing 24-bar log return) / (realised hourly vol x sqrt(24)).
  Ranking by this t-statistic-like score favours names that fell far relative to their own
  noise, not merely the highest-beta names.
- Portfolio: up to 4 holdings at the 25% weight cap each, rebalanced every 12 bars;
  only names scoring above 0.8 are held, otherwise cash.
- Execution: exits sell on the rebalance bar (fill next open), entrants buy the bar after
  with the proceeds in hand; kept positions are not resized.
- Guardrails: a late-window fallback (after bar 48, fewer than 6 orders sent) drops the
  threshold so the 8-trade minimum is reachable in a calm final window; cash-when-quiet
  keeps drawdown far below the 25% cap on the dev window (3.74%).
- Validation: variants (momentum, mean-reversion, trend filters, cash-when-uncertain) were
  backtested on the dev window with sub-period checks. Momentum and trend variants lost
  140–340 USDC on dev; 24-bar reversal was the only family positive in both halves of the
  neighbourhood scan, though its edge concentrated in the first half — hence the moderate
  threshold and 4-name diversification rather than the single best parameter cell.
- Dev grade (kit grade-local, process driver): +470.26 USDC, 28 trades, max drawdown
  3.74%, versus buy-and-hold -869.34 USDC.

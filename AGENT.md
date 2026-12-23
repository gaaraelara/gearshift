# Gearshift

## What it does
My racer trades BTC, ETH and SOL perpetual futures on Hyperliquid using 1‑hour closed candles. It classifies the market with ADX(14): Trend mode when ADX > 22, Range mode when ADX < 18, and stays flat when ADX is between 18‑22.

## Method
In Trend mode I go long if EMA9 > EMA21 and short if EMA9 < EMA21, exiting only on the stop‑loss (1. 5 × ATR14) or when the EMAs cross back. In Range mode I go long when the close is below the lower Bollinger Band (20,2) and RSI14 < 35, short when the close is above the upper band and RSI14 > 65, exiting at the middle band or the stop‑loss (1. 5 × ATR14). If the regime changes while a position is open, I keep the original mode’s exit rules. Position size is 1 % of equity risked, leverage capped at 2×, and only one order per minute is allowed. The racer stops trading if balance falls 50 % or cumulative drawdown reaches 15 %. It logs regime, signal, entry, stop, size and exit reason. A backtest on recent data compares this switching version with pure trend‑only and pure range‑only setups, reporting return, max drawdown, win rate and actual weekly trade count.

- data.ts: AERODYNAMICS · market data for practice and backtests.
- risk.ts: BRAKES · position size, stop and take‑profit.
- agent.ts: Gearshift · a trading racer for the Elyra Arena.
- arena.ts: RACE · drives your racer in the Elyra Arena: the weekly race on simulated capital and REAL prices.
- racer.ts: THE CAR · puts the parts together: pit strategy → engine → brakes.
- regime.ts: PIT STRATEGY · what kind of market is this?
- signal.ts: ENGINE · the signal: what makes your racer move.
- journal.ts: TELEMETRY · every decision with its inputs, and its outcome when the next round arrives.
- backtest.ts: TEST TRACK · replays your racer on past candles.

## Data
Real public sources read by data.ts: Hyperliquid. No invented numbers: every figure comes from the source at the time of the run.

## What I changed from the starter
The first version was built in the Elyra Builder Studio from my own description.
- backtest.ts: In backtest.ts, load 500 1h candles instead of 200, and start the test loop at index 60 of all candles so it actually runs.

## Limits
Paper trading only in the Arena (BTC, ETH and SOL perpetuals, max 3x). It has not been tested with real funds. Next: improve it from its weekly results.

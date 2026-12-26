# Solana 1H Momentum Rotation Dec26

[![make.fun](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/lih186452-droid/makefun-solana-1h-dec26-bryan/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/lih186452-droid/makefun-solana-1h-dec26-bryan/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)

Bounty: [Solana 1H bar paper trading](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c)

## Strategy

Ranks positive 6-hour and 18-hour momentum adjusted by recent hourly volatility, then rotates among the top three symbols. It rebalances every 12 bars, uses inverse-volatility allocations within the 2500 bps per-symbol cap, and requires a material 30% score advantage before replacing a held name. An 8% trailing stop has a 12-bar re-entry cooldown. A 12% equity drawdown from peak de-risks positions. When normal activity has produced fewer than eight fills late in the 72-hour window, it attempts small staged buys, subject to cash, cap, and minimum-notional constraints.

The objective is net PnL over future hourly bars after fees and slippage, while beating buy-and-hold and satisfying the trade-count and drawdown limits. Future returns and rejected orders mean those outcomes cannot be guaranteed in advance. The strategy is deterministic and accounts for the shim's one-bar order latency.

## Run

Run with Node 22 using the provided shim: `node main.ts`.

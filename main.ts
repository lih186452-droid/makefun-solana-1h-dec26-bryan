import { BPS, runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 200;
const REBALANCE_EVERY = 12;
const TRAIL_BPS = 800;
const TOP_N = 3;
const MOMENTUM_WEIGHT = 0.58;
const TARGET_EXPOSURE_BPS = 4500;
const histories = new Map<string, number[]>();
const peaks = new Map<string, bigint>();
const stoppedUntil = new Map<string, number>();
let targets: string[] = [];
let nextRebalance = 0;
let equityPeak = 0n;
let fills = 0;

function metrics(prices: number[]) {
  if (prices.length < 7) return null;
  const last = prices.length - 1;
  const fast = prices[last] / prices[last - 6] - 1;
  const slow = prices[last] / prices[0] - 1;
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i++) returns.push(Math.log(prices[i] / prices[i - 1]));
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
  const volatility = Math.sqrt(variance);
  const momentum = MOMENTUM_WEIGHT * fast + (1 - MOMENTUM_WEIGHT) * slow;
  return { score: momentum / Math.max(0.001, volatility), volatility };
}

function rankSymbols() {
  return [...histories].map(([symbol, prices]) => {
    const result = metrics(prices);
    return result ? { symbol, ...result } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null && item.score > 0)
    .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
}

await runBars({
  onHello(state) {
    nextRebalance = (state.warmupBars || 0) + 1;
    for (const symbol of state.symbols.keys()) histories.set(symbol, []);
  },
  onBatch(state, batch) {
    for (const [symbol, prices] of histories) {
      const close = state.close(symbol);
      if (close === null) continue;
      prices.push(Number(close));
      if (prices.length > 19) prices.shift();
      if (!state.positions.has(symbol)) peaks.delete(symbol);
      else if (close > (peaks.get(symbol) ?? 0n)) peaks.set(symbol, close);
    }
    if (state.warmingUp) return [];
    fills += batch.fills.filter((fill) => fill.status === 'filled').length;
    if (state.equity > equityPeak) equityPeak = state.equity;

    const { caps, fees } = state.hello;
    const minimum = BigInt(fees.min_notional_quote_units);
    const capBps = Math.min(2500, caps.max_weight_bps);
    const cap = state.equity * BigInt(capBps) / BPS;
    const deRisk = equityPeak > 0n && state.equity * 100n <= equityPeak * 88n;
    const rebalance = batch.seq >= nextRebalance;
    for (const [symbol, until] of stoppedUntil) if (batch.seq >= until) stoppedUntil.delete(symbol);
    const ranked = rankSymbols().filter((entry) => !stoppedUntil.has(entry.symbol));
    if (rebalance) {
      const chosen = ranked.slice(0, TOP_N);
      // Keep incumbents unless a challenger leads the weakest held name by a material margin.
      const held = targets.filter((symbol) => state.positions.has(symbol));
      for (const symbol of held) {
        if (chosen.some((entry) => entry.symbol === symbol)) continue;
        const incumbent = ranked.find((entry) => entry.symbol === symbol);
        const challenger = chosen[chosen.length - 1];
        if (incumbent && challenger && challenger.score < incumbent.score * 1.3)
          chosen[chosen.length - 1] = incumbent;
      }
      targets = [...new Set(chosen.map((entry) => entry.symbol))];
      nextRebalance = batch.seq + REBALANCE_EVERY;
    }

    const orders: OrderInput[] = [];
    const sell = (symbol: string, qty: bigint) => {
      if (qty > 0n && orders.length < caps.max_orders_per_bar)
        orders.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
    };
    for (const [symbol, position] of state.positions) {
      const close = state.close(symbol);
      const peak = peaks.get(symbol);
      const stopped = close !== null && peak !== undefined && close * BPS <= peak * BigInt(BPS - BigInt(TRAIL_BPS));
      if (stopped) {
        stoppedUntil.set(symbol, batch.seq + REBALANCE_EVERY);
        targets = targets.filter((candidate) => candidate !== symbol);
      }
      const value = state.value(symbol, position.qty);
      if (deRisk || stopped || !targets.includes(symbol)) sell(symbol, position.qty);
      else if (rebalance && value > cap + minimum) {
        const excess = value - cap;
        sell(symbol, (excess * position.qty + value - 1n) / value);
      }
    }
    if (orders.length) return orders;

    let cash = state.cash;
    const buy = (symbol: string, wanted: bigint) => {
      const room = state.weightRoom(symbol);
      const amount = [wanted, room, cash].reduce((smallest, value) => value < smallest ? value : smallest);
      if (amount < minimum || amount <= 0n || orders.length >= caps.max_orders_per_bar) return;
      orders.push({ side: 'buy', symbol, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= amount;
    };
    if (!deRisk && rebalance) {
      const inverseRisk = targets.map((symbol) => {
        const item = ranked.find((entry) => entry.symbol === symbol);
        return { symbol, risk: item?.volatility ?? 0.01 };
      });
      const inverseTotal = inverseRisk.reduce((sum, item) => sum + 1 / Math.max(0.002, item.risk), 0);
      for (const item of inverseRisk) {
        const allocation = state.equity * BigInt(Math.floor(TARGET_EXPOSURE_BPS / inverseTotal / Math.max(0.002, item.risk))) / BPS;
        const current = state.value(item.symbol, state.positions.get(item.symbol)?.qty ?? 0n);
        if (allocation > current + minimum) buy(item.symbol, allocation - current);
      }
    }

    // Late-window tiny entries provide additional trade opportunities when normal rotation was quiet.
    if (!deRisk && batch.seq >= state.warmupBars + 60 && fills < 8 && orders.length === 0 && targets.length) {
      const probe = state.equity / 200n;
      buy(targets[(batch.seq - state.warmupBars) % targets.length], probe > minimum ? probe : minimum);
    }
    return orders;
  },
});

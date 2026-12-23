// Harbor Quality Momentum — live paper-trading bot for predicted-stocks-week-01.
//
// Why this shape? The race scores annualized MPPM at gamma = 10 over five
// NYSE sessions. That objective punishes variance far harder than it
// rewards raw return, and paid places require beating plain cash. So the
// strategy is deliberately unexciting: hold a modest slice of paper equity
// in a diversified basket of liquid index funds and quality mega-caps,
// enter in small slices instead of one lump, and otherwise sit still.
// No leverage, no shorting, no options-shaped bets, no churn — every extra
// round trip only adds variance the scorer will tax.
//
// The basket pairs two broad index funds (SPY, QQQ) with six cash-rich
// mega-cap compounders. Equal notional per name keeps any single earnings
// surprise from dominating the week's equity path, and the index sleeves
// damp the idiosyncratic wobble of the single names.
//
// Usage:
//   CT_API_KEY=... COMMIT8=<submitted commit prefix> node bot.mjs
//   CT_API_KEY=... COMMIT8=... MODE=flatten node bot.mjs
//   DRY_RUN=1 COMMIT8=abcd1234 node bot.mjs        # prints the plan only
//
// Environment knobs (all optional except the key and commit tag):
//   PREDICTED_API_URL  API base, default https://api.predicted.gg
//   SLICE_NOTIONAL     dollars per slice per name, default 750
//   SLICES             entry slices per name, default 2
//   START_N            first order counter value, default 1
//   MODE               "enter" (default) or "flatten"

const API_BASE = (process.env.PREDICTED_API_URL || "https://api.predicted.gg").replace(/\/+$/, "");
const DRY_RUN = process.env.DRY_RUN === "1";
const MODE = (process.env.MODE || "enter").toLowerCase();
const COMMIT8 = (process.env.COMMIT8 || "").trim().toLowerCase();
const SLICE_NOTIONAL = process.env.SLICE_NOTIONAL || "750";
const SLICES = Number.parseInt(process.env.SLICES || "2", 10);
const START_N = Number.parseInt(process.env.START_N || "1", 10);

// Two index sleeves first, then the single names: if a run is interrupted
// halfway, the portfolio still holds the most diversified pieces.
const BASKET = ["SPY", "QQQ", "AAPL", "MSFT", "NVDA", "AMZN", "META", "GOOGL"];

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function checkConfig() {
  if (!/^[0-9a-f]{8}$/.test(COMMIT8)) {
    fail("COMMIT8 must be the first 8 hex chars of the submitted commit");
  }
  if (!DRY_RUN && !process.env.CT_API_KEY) {
    fail("CT_API_KEY is required unless DRY_RUN=1");
  }
  if (!Number.isFinite(SLICES) || SLICES < 1 || SLICES > 10) {
    fail("SLICES must be between 1 and 10");
  }
  if (!/^[0-9]+(\.[0-9]+)?$/.test(SLICE_NOTIONAL) || Number(SLICE_NOTIONAL) <= 0) {
    fail("SLICE_NOTIONAL must be a positive decimal string");
  }
  if (!["enter", "flatten"].includes(MODE)) {
    fail(`MODE must be "enter" or "flatten", got "${MODE}"`);
  }
}

// Order tags tie every race fill back to the submitted commit. The counter
// only ever moves forward within a run so tags stay unique and ordered.
let counter = START_N;
function nextTag() {
  const tag = `mf1.${COMMIT8}.${counter}`;
  counter += 1;
  return tag;
}

async function api(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${process.env.CT_API_KEY}`,
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Leave body null; the error branch below reports the raw text.
  }
  if (!response.ok) {
    const detail = body?.message || body?.code || text.slice(0, 300);
    throw new Error(`HTTP ${response.status} ${path}: ${detail}`);
  }
  return body;
}

async function placeOrder(order) {
  if (DRY_RUN) {
    console.log(`[dry-run] ${JSON.stringify(order)}`);
    return { dryRun: true };
  }
  const accepted = await api("/v1/orders", {
    method: "POST",
    body: JSON.stringify(order),
  });
  const placed = accepted?.order || accepted;
  console.log(
    `${order.client_order_id} ${order.side} ${order.symbol} ` +
      `status=${placed?.status ?? "accepted"} id=${placed?.id ?? placed?.order_id ?? "?"}`,
  );
  return accepted;
}

// Entry plan: SLICES rounds over the whole basket. Round-robin ordering
// means an interrupted run leaves a balanced partial basket instead of a
// full position in the first name and nothing in the rest.
function entryPlan() {
  const plan = [];
  for (let slice = 0; slice < SLICES; slice += 1) {
    for (const symbol of BASKET) {
      plan.push({
        client_order_id: nextTag(),
        symbol,
        asset_class: "stock",
        side: "buy",
        type: "market",
        time_in_force: "day",
        notional: SLICE_NOTIONAL,
      });
    }
  }
  return plan;
}

// Preflight equity guard: the whole point of the sizing is staying a small
// fraction of paper equity, so refuse to enter if the configured plan
// would exceed a quarter of the account. A failed account read is not
// fatal — the venue still enforces its own limits — but a successful read
// that shows an oversized plan stops the run before any order is sent.
async function guardExposure(totalNotional) {
  if (DRY_RUN) return;
  let account;
  try {
    account = await api("/v1/account");
  } catch {
    console.log("account preflight unavailable; continuing without the guard");
    return;
  }
  const equity = Number(
    account?.equity ?? account?.account?.equity ?? account?.cash ?? NaN,
  );
  if (!Number.isFinite(equity) || equity <= 0) return;
  const share = totalNotional / equity;
  console.log(
    `paper equity $${equity.toFixed(2)}; plan is ${(share * 100).toFixed(1)}% of it`,
  );
  if (share > 0.25 && process.env.ALLOW_LARGE !== "1") {
    fail("plan exceeds 25% of paper equity; lower SLICE_NOTIONAL or set ALLOW_LARGE=1");
  }
}

async function enter() {
  const plan = entryPlan();
  const total = Number(SLICE_NOTIONAL) * plan.length;
  console.log(
    `entering ${plan.length} slices across ${BASKET.length} names, ` +
      `$${SLICE_NOTIONAL} each, $${total} total paper notional`,
  );
  await guardExposure(total);
  // Sequential on purpose: the first rejection (for example a closed NYSE
  // session) aborts the run instead of spraying sixteen doomed orders,
  // and tags already consumed are never reused by a later retry because
  // the operator restarts with a fresh START_N.
  let sent = 0;
  for (const order of plan) {
    await placeOrder(order);
    sent += 1;
  }
  console.log(
    DRY_RUN
      ? `dry-run complete: ${sent}/${plan.length} orders planned, none sent`
      : `entry complete: ${sent}/${plan.length} orders accepted`,
  );
}

// Flatten reads live positions and market-sells each basket name back to
// zero. It only touches symbols this strategy owns, so a stray manual
// position is never swept up by accident.
async function flatten() {
  if (DRY_RUN) {
    for (const symbol of BASKET) {
      console.log(`[dry-run] would sell any open ${symbol} position (${nextTag()})`);
    }
    return;
  }
  const payload = await api("/v1/positions");
  const rows = Array.isArray(payload) ? payload : payload?.positions || [];
  let sold = 0;
  for (const row of rows) {
    const symbol = row.symbol || row.instrument;
    const qty = Number(row.qty ?? row.quantity ?? row.shares ?? 0);
    if (!BASKET.includes(symbol) || !(qty > 0)) continue;
    await placeOrder({
      client_order_id: nextTag(),
      symbol,
      asset_class: "stock",
      side: "sell",
      type: "market",
      time_in_force: "day",
      qty: String(qty),
    });
    sold += 1;
  }
  console.log(sold === 0 ? "nothing to flatten" : `flattened ${sold} position(s)`);
}

checkConfig();
try {
  if (MODE === "flatten") {
    await flatten();
  } else {
    await enter();
  }
} catch (error) {
  fail(error.message);
}

// Harbor Quality Momentum — sandbox entrypoint for predicted-stocks-week-01.
//
// The grader runs this file twice in a network-isolated container and
// expects byte-identical output, so the program is deliberately boring:
// read the committed bind receipt, sanity-check its shape, and copy the
// exact original bytes to /output/PREDICTED.json. Nothing here depends on
// the clock, randomness, the network, or environment secrets, which keeps
// both runs identical by construction rather than by luck.

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type BindReceipt = {
  handle?: unknown;
  order?: { client_order_id?: unknown };
  receipt?: { signature?: unknown; agent_id?: unknown };
};

const here = dirname(fileURLToPath(import.meta.url));

// In the sandbox the repository is mounted at /bot; when a developer runs
// this file from a checkout, the receipt sits next to it. Prefer the
// sandbox mount when it exists so grading never picks up a stray copy.
function locateReceipt(): string {
  const candidates = ["/bot/PREDICTED.json", join(here, "PREDICTED.json")];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("PREDICTED.json not found next to main.ts or under /bot");
}

function assertUsableReceipt(raw: string): void {
  let parsed: BindReceipt;
  try {
    parsed = JSON.parse(raw) as BindReceipt;
  } catch {
    throw new Error("PREDICTED.json is not valid JSON");
  }
  if (typeof parsed.handle !== "string" || parsed.handle.length === 0) {
    throw new Error("PREDICTED.json is missing the agent handle");
  }
  const nonce = parsed.order?.client_order_id;
  if (typeof nonce !== "string" || !/^mf1:[a-z2-7]{40}$/.test(nonce)) {
    throw new Error("bind order client_order_id is not an mf1: nonce");
  }
  const signature = parsed.receipt?.signature;
  if (typeof signature !== "string" || signature.length === 0) {
    throw new Error("receipt.signature is missing");
  }
}

function main(): void {
  const source = locateReceipt();
  const raw = readFileSync(source, "utf8");
  assertUsableReceipt(raw);

  // OUTPUT_DIR exists only so a developer can smoke-test outside the
  // sandbox; grading leaves it unset and gets the canonical /output.
  const outDir = process.env.OUTPUT_DIR?.trim() || "/output";
  mkdirSync(outDir, { recursive: true });
  copyFileSync(source, join(outDir, "PREDICTED.json"));
  console.log(`copied bind receipt from ${source} to ${join(outDir, "PREDICTED.json")}`);
}

main();

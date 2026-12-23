/*
 * TELEMETRY · every decision with its inputs, and its outcome when the next round arrives.
 * The file is a simple JSON Lines log (journal.jsonl). Each line is a JSON object.
 * When a decision is made we write a line with the snapshot data and the decision.
 * When the next market snapshot arrives we try to locate the previous decision for the same asset
 * (the most recent line without an `outcome` field) and write a new line that records the result.
 * This keeps the log easy to read and lets you later analyse which trades won or lost.
 */
import { appendFile, readFile } from "node:fs/promises";
import type { Decision, Snapshot } from "./racer.js";

/**
 * Record a decision and, if possible, the outcome of the previous open trade for the same asset.
 * @param snap  The market snapshot that was used to generate the decision.
 * @param d     The decision produced by the racer.
 */
export async function record(snap: Snapshot, d: Decision) {
  const price = snap.candles[snap.candles.length - 1]?.c ?? null;
  const timestamp = new Date().toISOString();

  // 1 Write the current decision.
  const entry = { at: timestamp, asset: snap.asset, price, ...d };
  await appendFile("journal.jsonl", JSON.stringify(entry) + "\n");

  // 2 Try to write the outcome of the previous open position for the same asset.
  //    We look for the most recent line for this asset that does NOT have an `outcome` field.
  try {
    const data = await readFile("journal.jsonl", "utf8");
    const lines = data.trim().split(/\n/).reverse(); // newest first
    for (const line of lines) {
      const obj = JSON.parse(line);
      if (obj.asset === snap.asset && obj.outcome === undefined && obj.action !== "flat") {
        // Assume the trade closed at the current price.
        const profit = obj.action === "long" ? price - obj.entryPrice : obj.entryPrice - price;
        const outcome = { outcome: profit > 0 ? "win" : "loss", profit };
        const outcomeEntry = { at: timestamp, asset: snap.asset, ...outcome };
        await appendFile("journal.jsonl", JSON.stringify(outcomeEntry) + "\n");
        break;
      }
    }
  } catch (e) {
    // If the file does not exist yet or parsing fails we simply skip outcome logging.
    // The next round will try again.
  }
}

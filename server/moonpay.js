// MoonPay Commerce's messages: checking that one is genuine, and reading it.
//
// This is a REHEARSAL. MoonPay isn't connected: nothing here goes on the internet,
// there's no key and no wallet address, and no web address takes its messages.
// pretend() writes the messages MoonPay would send, signed with a secret made up
// each time the server starts, so nobody outside can write one that counts.
//
// The format: https://dev.commerce.moonpay.com/reference/webhook/deposit/payloads
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

// Deposits would be swapped to USDC on Solana on the way in, so that what arrives
// is worth what it says. Anything else is refused, rather than guessed at.
const USDC = { name: "USD Coin", symbol: "USDC", decimals: 6, mintAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", blockchain: { name: "SOL", symbol: "SOL" } };
const FEE = 0.02; // what they keep from each deposit, before it reaches us
const PER_CENT = 10 ** (USDC.decimals - 2); // their smallest units in one cent

export const sign = (text, secret) => createHmac("sha256", secret).update(text).digest("hex");
export function genuine(text, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(text, secret), "hex"));
}

// What a message means, or null for one that isn't genuine or doesn't make sense.
// kind: "arrived" (the only one that adds money), "small", "review" or "other".
export function read(text, signature, secret) {
  if (!genuine(text, signature, secret)) return null;
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  const user = Number(/^user-([1-9]\d{0,14})$/.exec(m?.customerId)?.[1]);
  const kind = { DEPOSIT_TX_CONFIRMED: "arrived", DEPOSIT_BELOW_MINIMUM: "small", DEPOSIT_UNDER_REVIEW: "review" }[m?.event] ?? "other";
  if (kind === "other") return { kind };
  if (!user) return null;
  if (kind !== "arrived") return { kind, user };
  const { currency, amount, txIdempotencyKey: tx, originalCurrency, transactionObject } = m;
  if (currency?.symbol !== USDC.symbol || currency.decimals !== USDC.decimals || currency.mintAddress !== USDC.mintAddress) return null;
  if (transactionObject?.meta?.transactionStatus !== "SUCCESS" || typeof tx !== "string" || !tx || tx.length > 200 || typeof amount !== "string" || !/^\d{1,15}$/.test(amount)) return null;
  // A part of a cent is left out, so nobody is credited more than arrived.
  const cents = Math.floor(Number(amount) / PER_CENT);
  return cents > 0 ? { kind, user, cents, tx, coin: originalCurrency?.symbol ?? USDC.symbol } : null;
}

export const makeSecret = () => randomBytes(48).toString("base64");

// A message like MoonPay's, for someone who sent this many cents.
export function pretend(event, { user, cents, coin }, secret) {
  const sent = cents * PER_CENT, fee = Math.round(sent * FEE), tx = `rehearsal-${randomUUID()}`, arrived = event === "DEPOSIT_TX_CONFIRMED";
  const text = JSON.stringify({
    event, depositId: "rehearsal", customerId: `user-${user}`,
    amount: arrived ? String(sent - fee) : "0", feesPaid: arrived ? String(fee) : "0", gasCharge: "0", grossAmount: arrived ? String(sent) : "0",
    currency: USDC, originalCurrency: { symbol: coin }, originalAmountInUSD: String(sent),
    webhookDeliveryIdempotencyKey: `${event}:${tx}`, txIdempotencyKey: tx,
    ...(arrived ? { transactionObject: { paymentType: "DEPOSIT", meta: { amount: String(sent - fee), transactionType: "DEPOSIT", transactionStatus: "SUCCESS" } } } : {}),
  });
  return { text, signature: sign(text, secret) };
}

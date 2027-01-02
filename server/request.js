// Request Network: makes payment pages, asks whether one was paid, and checks that
// a message really came from them. Their guide: https://docs.request.network
//
// Customers can only use the practice network, Sepolia, where coins are free and
// worth nothing. The one real network is for the owners' own money (see cash.js).
// README.md lists what has to be done before that can change.
//
// Money never passes through here. Customers pay straight into the owner's wallet,
// and the owner pays withdrawals from that wallet by hand, so there is no private
// key. What is needed comes from dashboard.request.network:
//   clientId     lets us use their service, as a "backend" one with no domains
//   destination  the wallet, network and coin to be paid in
//   secret       what they sign their messages with
import { createHmac, timingSafeEqual } from "node:crypto";
import { Problem } from "./rules.js";

const API = "https://api.request.network/v2/", PAGES = "https://pay.request.network/";
// The networks we take, each with its coins: the address that has to match, what to
// call it, and their name for it.
const PRACTICE = {
  11155111: { name: "sepolia", label: "the Sepolia practice network", coins: {
    "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238": { coin: "USDC", id: "fUSDC-sepolia" },
    "0xf046b3ca5ae2879c6bacc4d42faf363ee8379f78": { coin: "USDT", id: "fUSDT-sepolia" },
    "0x370de27fdb7d1ff1e1baa7d11c5820a324cf623c": { coin: "FAU", id: "FAU-sepolia" },
  } },
};
// Real networks customers can pay with. Base USDC is the launch network.
const REAL = {
  8453: { name: "base", label: "the Base network", coins: { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { coin: "USDC", id: "USDC-base" } } },
};
// For the owners' own money, in their private copy.
const OWN = {
  8453: { name: "base", label: "the Base network", coins: { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { coin: "USDC", id: "USDC-base" } } },
};
const WALLET = /^0x[0-9a-f]{40}$/i, ID = /^[\w-]{1,200}$/;
const AWAY = "Request Network isn't answering right now. Try again in a minute.";

export class RequestNetwork {
  constructor({ clientId = "", destination = "", secret = "", ask = fetch, real = false, own = false, networks = own ? OWN : real ? REAL : PRACTICE } = {}) {
    Object.assign(this, { clientId, destination, secret, ask, ready: false });
    if (!clientId && !destination) return; // not set up yet
    const [, wallet, chain, token] = /^(0x[0-9a-f]{40})@eip155:(\d+)#[0-9a-f]{8}:(0x[0-9a-f]{40})$/i.exec(destination) ?? [];
    if (!clientId || !wallet) throw new Error("RN_CLIENT_ID and RN_DESTINATION both have to be set, copied whole from dashboard.request.network.");
    const network = Object.hasOwn(networks, chain) ? networks[chain] : null;
    if (!network) throw new Error(own ? "RN_DESTINATION isn't on the Base network." : real ? "RN_DESTINATION isn't on a real network in server/request.js." : "RN_DESTINATION isn't on the Sepolia test network. Real money isn't allowed yet. See server/README.md.");
    const known = network.coins[token.toLowerCase()];
    if (!known) throw new Error("RN_DESTINATION isn't for a coin in server/request.js.");
    Object.assign(this, { wallet, network, coin: known.coin, currency: known.id, ready: true });
  }

  async call(path, body) {
    if (!this.ready) throw new Problem("Request Network isn't set up yet.", 503);
    let response, told;
    try {
      // Called on its own, because Cloudflare's fetch won't run as part of an object.
      const { ask } = this;
      response = await ask(API + path, {
        method: body ? "POST" : "GET", signal: AbortSignal.timeout(8000), redirect: "manual",
        headers: { "x-client-id": this.clientId, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body),
      });
      told = await response.json();
    } catch (error) { console.error(`Request Network: ${error.message}`); throw new Problem(AWAY, 502); }
    if (response.ok) return told;
    console.error(`Request Network said ${response.status} to ${path.split("/")[0]}: ${String(told?.message).slice(0, 300)}`);
    throw new Problem(AWAY, 502);
  }
  async make(path, body) {
    const { requestIds, securePaymentUrl: url } = await this.call(path, body);
    if (requestIds?.length !== 1 || !ID.test(requestIds[0]) || typeof url !== "string" || !url.startsWith(PAGES)) { console.error("Request Network sent something we don't understand."); throw new Problem(AWAY, 502); }
    return { request: requestIds[0], url };
  }
  // A page where a customer pays us this many cents.
  page(cents, reference, back = null) {
    return this.make("secure-payments", { requests: [{ destinationId: this.destination, amount: dollars(cents) }], reference, ...(back ? { redirectUrl: back, redirectLabel: "Back to DualTrading" } : {}) });
  }
  // A page where the owner pays someone. Nothing is sent until they sign it.
  payout(cents, wallet, reference) {
    return this.make("secure-payments/payouts", { recipient: wallet, creatorWalletAddress: this.wallet, network: this.network.name, currency: this.currency, amount: dollars(cents), reference });
  }
  // Null until all of it has been paid. wallet is null if they don't know who paid.
  async paid(request) {
    const told = await this.call(`request/${encodeURIComponent(request)}`);
    if (told?.hasBeenPaid !== true || (told.requestId !== undefined && told.requestId !== request)) return null;
    const wallet = [told.payerEoaAddress, told.payerAddress].find((w) => typeof w === "string" && WALLET.test(w));
    return { wallet: wallet ?? null, tx: typeof told.txHash === "string" ? told.txHash.slice(0, 200) : null };
  }
  genuine(text, signature) { return genuine(text, signature, this.secret); }
}

const dollars = (cents) => (cents / 100).toFixed(2);
export const sign = (text, secret) => createHmac("sha256", secret).update(text).digest("hex");
export function genuine(text, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(text, secret), "hex"));
}

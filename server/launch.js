// What has to be true before this site may take real money. CASH_MODE "live" is
// refused until nothing is missing, so it can't be switched on by accident.
// Everything here is public. Only fill in what the owners have confirmed.
import { BLOCKED } from "./access.js";

export const LAUNCH = {
  // The day of the lawyer's written yes to this exact format, like "2027-01-31".
  // Only the date. Their advice itself stays out of this project.
  lawyer: "",
  // Where that advice says customers may live, as two letters each, like "SG".
  // Nobody anywhere else can pay or take a paid evaluation.
  countries: [],
  // Who customers are paying. The wallet page shows it.
  seller: { name: "", address: "", email: "", phone: "" },
};

// What's still missing, in words. Empty means ready.
export function missing({ lawyer, countries, seller }) {
  const list = [];
  if (!/^20\d\d-\d\d-\d\d$/.test(lawyer)) list.push("the date of the lawyer's written yes");
  if (!countries.length || !countries.every((c) => /^[A-Z]{2}$/.test(c))) list.push("the countries customers may live in");
  if (countries.some((c) => BLOCKED.includes(c))) list.push("a list of countries without the ones the site is closed in");
  for (const part of ["name", "address", "email", "phone"]) if (!seller[part]?.trim()) list.push(`the seller's ${part}`);
  return list;
}

# The DualTrading server

It keeps the accounts, balances and results, follows the live prices, and decides who passes. Demo credits and test money only. It runs on Cloudflare or any computer with Node.js, and is live at https://dualtrading.dualtrading.workers.dev.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.13 or newer. There's nothing else to install.

```bash
node server/main.js
```

It runs at `http://127.0.0.1:8787`, and only your computer can reach it. It needs the internet for live prices from Hyperliquid, and `/api/health` says whether they're arriving. To test it:

```bash
node --test server/test.js
```

To try the whole site with it, also run `python3 -m http.server 8124` in the main folder, then open `http://localhost:8124/play.html?server=http://127.0.0.1:8787`. Use another browser, or a private window, as a second person.

## Settings

Set these as environment variables where it's hosted.

| Name | What it does | If left out |
|---|---|---|
| `PORT` | The port to use | `8787` |
| `HOST` | `0.0.0.0` lets other computers reach it | `127.0.0.1`, this computer only |
| `DATABASE` | Where to keep the database file | `server/data/dualtrading.db` |
| `ORIGINS` | The websites allowed to use it, with commas between | The live site, and a local copy on port 8124 |
| `TRUST_PROXY` | Set to `1` only if the host puts its own proxy in front, or people could dodge the login limits. Cloudflare doesn't use it | Off |
| `CASH_MODE` | `test` switches on the private checkout, with pretend money. There is no other kind | `off` |
| `CASH_CODE` | What invited people type to open the checkout. At least 8 characters | Nobody can open it |
| `OWNER_CODE` | The same for the owner, who also sees the books. Different from `CASH_CODE` | Nobody sees the books |

`CASH_CODE` and `OWNER_CODE` are secrets. Never write them in a file here.

## Hosting it on Cloudflare

This puts the website and the server at one address. It needs a [Cloudflare account](https://dash.cloudflare.com/sign-up). The program is small enough for the free plan, but if making accounts fails with error 1102, the free plan's computing limit is the reason and the $5 a month plan fixes it.

Run these in the `server/cloudflare` folder. The first one opens Cloudflare's own page to log in. The second one puts the site online.

```bash
npx wrangler@4 login
npx wrangler@4 deploy
```

The first time on a new account, it asks for a name for your `workers.dev` address. Ours is `dualtrading`. It then prints the address, which can take a few minutes to start working. Open `/api/health` there twice, a few seconds apart. It's ready when it says `"prices":true`.

The private checkout is on, with `CASH_MODE` as `test` in `wrangler.jsonc`, or `off` to close it. Nobody can get in until both codes are set. Each of these asks you to type a code, which Cloudflare keeps secret. They need at least 8 characters and have to be different.

```bash
npx wrangler@4 secret put CASH_CODE
npx wrangler@4 secret put OWNER_CODE
```

- Every `deploy` or new code restarts the server, which calls off any evaluation that's running and gives the fees back. Do it when nobody is trading. The pages change at once, but [the server can take up to 5 minutes](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/) if someone is using it
- Merging on GitHub doesn't update this copy. Deploy from an up-to-date `main`
- `npx wrangler@4 dev` tries it on your own computer first. Copy `.dev.vars.example` to `.dev.vars` to have the private checkout there, with the codes in that file
- This copy talks to its own server by itself, so `SERVER` in `js/online.js` stays empty and the GitHub copy stays as it is
- It all runs in one Durable Object, Cloudflare's name for a small program with its own database. `build.mjs` copies only the website's files, and turns the shared rules into a file, because Cloudflare doesn't allow `new Function`
- Cloudflare keeps 30 days of the database's history, but restoring it takes a few lines of code that aren't written yet. Deleting the Worker deletes everything

## Hosting it somewhere else

GitHub Pages can't run it. Any other host has to be one that:

- runs Node.js all the time, as one copy. Two copies would not see each other's traders
- has a disk that survives restarts. Without one, every account and balance is lost
- gives it an `https` address. Passwords must never travel without it
- makes backups of the database

Once it's running, open `/api/health` at its address. When that says `"ok":true`, put the address in `SERVER` in `js/online.js`, run `python3 tools/stamp.py`, and try it before merging. Everyone is asked to agree to the terms again and makes a new account.

The whole repository has to be there, because the server reads the rules from `js/market.js` and the prices from `js/live.js`.

## The files

- `app.js`: the web addresses, limits and live connections
- `main.js` and `file.js`: run it on an ordinary computer, with the database in a file
- `cloudflare/`: run it on Cloudflare instead
- `cash.js`: the private checkout, its codes, limits and books
- `access.js`: the countries the site is closed in, and letting testers in
- `moonpay.js`: checks and reads MoonPay's messages. A rehearsal, not connected
- `accounts.js`: names, passwords, staying logged in, and the record of demo credits
- `arena.js`: waiting for others, larger evaluations, invites, and starting and ending matches
- `match.js`: one evaluation: its price, orders, stops, ending early and results
- `store.js`: the database, and the only place money moves
- `rules.js` and `website.js`: take the rules and live prices from `js/market.js`, `js/live.js` and `js/pass.js`
- `test.js`: the tests

## The private checkout

**Switched off since January 2, 2027**, along with evaluations (`OPEN` in `js/pass.js`). To try it on your own computer, set `CASH_MODE=test` and the two codes. Its evaluations also need `OPEN`.

`checkout.html` and `cash.js`, with test money only. Someone with `CASH_CODE` can add pretend money, use it in evaluations against others in there, and ask to take it out. The owner marks each withdrawal as sent or refused, and the books show where every cent is. They should always add up.

The firm pays rewards from a **reward fund**, which the owner fills from the same page. Fees are the firm's income and never go into it. Before an evaluation starts, the most it could pay is set aside, and if there isn't enough the evaluation can't start and nobody is charged. What isn't paid goes back. A new server starts with an empty fund, so the owner has to fill it first.

It shows that the money side works before any real money is near it. `CASH_MODE` accepts `off` and `test`, and anything else keeps it off. Don't add a real mode before the steps below are done.

### The MoonPay rehearsal

The owner picked [MoonPay Commerce](https://dev.commerce.moonpay.com/docs/deposits.md) for deposits, if the steps below get done. The private checkout can play out the messages it sends: a deposit arriving, the same message twice, a faked one, too little sent, and one held for checks. `moonpay.js` reads them in MoonPay's own format and checks their signature, and `Cash.hear()` adds the money once.

It isn't connected. There's no key, no wallet address and no web address for MoonPay to send to, and only test money moves. Still to do before it could be, after the steps below:

- An address for their messages, and their `sharedToken` as a secret. Check the signature on the exact text that arrives
- Ask MoonPay's own server about each deposit before adding it, and look for any we weren't told about, because their messages can go missing
- A deposit address for each person, including what to do when MoonPay replaces one
- Withdrawals, signed by hand from the owner's wallet, so that its key never comes near the server
- The daily limit can't stop crypto that has already been sent, so decide what happens to it

## Real deposits and withdrawals

They aren't here, on purpose. A database can write down that someone has $50. It can't see that crypto has arrived, and it can't send any. That takes:

1. Legal advice on charging fees, paying rewards and holding people's money. Checks on age and identity will probably be needed too.
2. The seller's name, business address, email and phone number on the site
3. A way to know who paid. Each person needs their own deposit address, and something has to watch the blockchain and wait until each payment is final
4. A way to send withdrawals. That means a wallet's private key on a server, where anyone who breaks in can take everything. A payment provider does this, and step 3, without us holding the key
5. A short delay on orders, as explained below, or people with faster prices will use them to take real money

6. The reward fund in real money, put in by the owners and kept apart from fees and from people's balances. The rules and terms promise this

When those are done, a payment provider's message that money has arrived takes the place of `Cash.pretend()`. Check that message really came from them, and that it's for the right amount and hasn't been used before. The provider has to agree to this kind of business first, and many don't.

Never put a private key or recovery phrase in this project.

## Still to do

- Host it. Someone has to make the Cloudflare account
- **Faster prices.** Everyone trades at the server's price, so nobody can look ahead. But someone with a quicker connection to the exchange can see a move a fraction of a second before the server does. Before real money, fill each order at the first price that arrives after it
- Names only go through a short filter. People need a way to report one
- Backups, and something that warns us when it stops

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
| `CASH_MODE` | `test` switches on the private checkout, with test money. `live` is real money, and is refused until `launch.js` is filled in and `request.js` knows a real network | `off` |
| `CASH_CODE` | What invited people type to open the checkout. At least 8 characters | Nobody can open it |
| `OWNER_CODE` | The same for the owner, who also sees the books. Different from `CASH_CODE` | Nobody sees the books |
| `RN_CLIENT_ID` | A "backend" Client ID from Request Network, made with no allowed domains | Nobody can add money |
| `RN_DESTINATION` | The Destination ID there: the owner's wallet, the network and the coin. Only Sepolia is accepted | Nobody can add money |
| `RN_WEBHOOK_SECRET` | What they sign their messages with | Messages are refused. Payments still arrive, a little later |

The two codes, `RN_CLIENT_ID` and `RN_WEBHOOK_SECRET` are secrets. Never write them in a file here.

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
- `launch.js`: what has to be true before real money. Nothing is filled in yet
- `request.js`: talks to Request Network, and checks its messages. Test network only
- `accounts.js`: names, passwords, staying logged in, and the record of demo credits
- `arena.js`: waiting for others, larger evaluations, invites, and starting and ending matches
- `match.js`: one evaluation: its price, orders, stops, ending early and results
- `store.js`: the database, and the only place money moves
- `rules.js` and `website.js`: take the rules and live prices from `js/market.js`, `js/live.js` and `js/pass.js`
- `test.js`: the tests

## The private checkout

**Switched off since January 2, 2027**, along with evaluations (`OPEN` in `js/pass.js`). To try it on your own computer, set `CASH_MODE=test` and the two codes. Its evaluations also need `OPEN`.

`checkout.html` and `cash.js`, with test money only. Someone with `CASH_CODE` can add free coins from a practice network, use them in evaluations against others in there, and ask to take them out. The owner sends or refuses each withdrawal, and the books show where every cent is. They should always add up.

The firm pays rewards from a **reward fund**, which the owner fills from the same page. Fees are the firm's income and never go into it. Before an evaluation starts, the most it could pay is set aside, and if there isn't enough the evaluation can't start and nobody is charged. What isn't paid goes back. A new server starts with an empty fund, so the owner has to fill it first.

It shows that the money side works before any real money is near it. `CASH_MODE` `live` is locked, and wrong settings keep everything off. Don't unlock it before the steps below are done.

### Payments through Request Network

[Request Network](https://docs.request.network) makes the payment pages. It never holds the money: customers pay straight into the owner's own wallet. Ours only works on **Sepolia**, a practice network where the coins are free and worth nothing, and `request.js` refuses any other.

- **Adding money:** the server asks for a payment page for the exact amount, and the customer pays there. We then ask Request Network whether it was paid, and add the amount we wrote down, once. Nothing the browser or a message says can add money
- **Messages:** theirs go to `/api/request-network`, signed. They only tell us which payment to ask about. They can go missing, so waiting payments are also checked while someone has the page open, and about once a minute while the server is in use
- **Cancelled, then paid anyway:** it still counts, for 8 days. Their pages close after 7
- **Taking money out:** it goes back to the wallet the customer last paid from, so nobody types an address, and someone who steals a password can't send it elsewhere. The owner presses "Get ready to send" and signs it in their own wallet. Each withdrawal only ever gets one page, so it can't be paid twice
- **Their fee**, 0.9% in January 2027, isn't in our books. Customers are credited in full

**To try it on your own Mac:**

1. Get a wallet such as MetaMask, switch it to Sepolia, and get free test coins, including a little test ETH for network fees
2. Sign in at https://dashboard.request.network with it. Set up a payment destination on Sepolia, then make a Client ID with no allowed domains
3. Run `zsh tools/connect-request.sh` and paste both into the boxes
4. Run `CHECKOUT=yes npx wrangler@4 dev` in `server/cloudflare`, and open `/checkout.html` at the address it shows

Their messages can't reach your own computer, so `RN_WEBHOOK_SECRET` isn't needed there. Payments just take a little longer to show.

### The review copy

Online since January 2, 2027, at https://dualtrading-review.dualtrading.workers.dev. It's a copy of the whole site as customers would see it once evaluations open, so the owners' lawyer can try it like any customer. Anyone with the address can use it, from any country, without a code. The owner asked for that on January 2, 2027. It's hidden from search engines. It has its own address (`dualtrading-review`), database and codes, and uses practice coins on Sepolia. Every page says so. The owner's books at `wallet.html#owner` still need the owner's code. The live site isn't touched.

From `server/cloudflare`:

1. `wrangler deploy -c wrangler.review.jsonc`
2. `zsh tools/review-codes.sh`, from the main folder. It asks for the owner's code and the one to give out, in pop-up boxes. The owner's opens the books. The other only matters if `REVIEW` goes back to `"yes"`, which asks everyone for a code
3. `zsh tools/connect-request.sh review`, for the Client ID and Destination ID from the Sepolia setup above. Without them the wallet opens, but nothing can be paid in. `RN_WEBHOOK_SECRET` is optional: without it, the server asks about payments itself

`COPY=review` in `build.mjs` turns evaluations on in this copy only. In the pages, `soon-only` wording is for before they open and `open-only` for after, so the review copy shows the terms, rules and policy planned for launch. To take it down: `wrangler delete -c wrangler.review.jsonc`.

### Your own real money

`wrangler.own.jsonc` puts up one more private copy, `dualtrading-own`. It's the same site and the same wallet, but takes **real USDC on Base**, so the owners can try paying in and out with their own money before there are customers. There's no separate code for the door: `/developer.html` opens the owner's account, **Soup**, with one code, which is also its password. Soup is made the first time and can't be renamed or deleted. It's in the copy's database, so deploying again leaves it and its balance alone. Forgotten codes are changed with step 2. Only that code opens this copy. The server refuses to start there with a code for anyone else, or without the door. It has its own database, because one with test money in it can't be used.

1. `wrangler deploy -c wrangler.own.jsonc`, from `server/cloudflare`
2. `zsh tools/review-codes.sh own`, for Soup's code
3. `zsh tools/connect-request.sh own`, for a Client ID and a Destination ID for USDC on Base

Never run `wrangler delete` on it or rename it: that loses Soup and the record of its balance. Never give its code to a customer. This isn't the launch: customers need everything in the next section first.

## Real deposits and withdrawals

Customers can't use any, on purpose. Request Network covers the technical part, and only asks its users to follow the law, so nobody else will check the rest for us. Before adding a real network to `REAL` in `request.js`, which comes last:

1. Fill in `launch.js`. That needs legal advice that says this exact format is allowed where the owners and the customers live, and which licences it needs: charging fees, paying rewards and holding people's money. Checks on age and identity will probably be needed too
2. The seller's name, business address, email and phone number, also in `launch.js`. The wallet page shows them
3. ~~A short delay on orders.~~ Done: see "Faster prices" below
4. The reward fund in real money, put in by the owners and kept apart from fees and from people's balances. The rules and terms promise this
5. **Start with a new database.** One that has ever held test money is refused, so it can't turn into real money. On Cloudflare that means a new name instead of `"main"` in `worker.js`. Everyone makes a new account
6. Decide what happens to a payment from someone who should have been refused, such as from a closed country, because crypto that has been sent can't be turned away
7. Check where withdrawals would go when a customer pays from another network, or from a wallet that is itself a program. Sending to the wrong kind of address loses the money
8. Put `RN_WEBHOOK_SECRET` in, and have something warn us if the books stop adding up

**What `live` changes:** the customers' `wallet.html` takes over from the private page, nobody needs a code, new accounts get no free credits, and fees and rewards use the real balance. Only people in the listed countries can pay or take an evaluation, going by Cloudflare. Taking money out is never blocked by country. To begin with, evaluations are only against other people who are waiting, up to $100: no practice bots, no invites and nothing larger. The owner opens `wallet.html#owner` and enters the owner's code to see the books and send withdrawals.

Then set `OPEN` to `true` in `js/pass.js`, and update the pages that say evaluations aren't open.

Never put a private key or recovery phrase in this project.

## Still to do

- Host it. Someone has to make the Cloudflare account
- **Faster prices.** Someone with a quicker connection to the exchange can see a move before the server does. So everything a trader asks for waits half a second (`DELAY` in `match.js`), then uses the price of that moment. Half a second is a choice, not a measurement. Before real money, measure how far behind the exchange the server runs
- Names only go through a short filter. People need a way to report one
- Backups, and something that warns us when it stops

# The DualTrading server

It keeps the accounts, balances and results, follows the live prices, and decides who passes. Demo credits only. The website can use it, and is switched off until it's hosted.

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
| `TRUST_PROXY` | Set to `1` only if the host puts its own proxy in front, or people could dodge the login limits | Off |

## Hosting it

GitHub Pages can't run it. It needs a host that:

- runs Node.js all the time, as one copy. Two copies would not see each other's traders
- has a disk that survives restarts. Without one, every account and balance is lost
- gives it an `https` address. Passwords must never travel without it
- makes backups of the database

Once it's running, open `/api/health` at its address. When that says `"ok":true`, put the address in `SERVER` in `js/online.js`, run `python3 tools/stamp.py`, and try it before merging. Everyone is asked to agree to the terms again and makes a new account.

The whole repository has to be there, because the server reads the rules from `js/market.js` and the prices from `js/live.js`.

## The files

- `main.js`: the web addresses, limits and live connections
- `accounts.js`: names, passwords, staying logged in, and the demo wallet
- `arena.js`: waiting for others, larger evaluations, invites, and starting and ending matches
- `match.js`: one evaluation: its price, orders, stops, ending early and results
- `store.js`: the database, and the only place money moves
- `rules.js`: takes the rules and live prices from `js/market.js` and `js/live.js`
- `test.js`: the tests

## Real deposits and withdrawals

They aren't here, on purpose. A database can write down that someone has $50. It can't see that crypto has arrived, and it can't send any. That takes:

1. Legal advice on charging fees, paying rewards and holding people's money. Checks on age and identity will probably be needed too
2. A way to know who paid. Each person needs their own deposit address, and something has to watch the blockchain and wait until each payment is final
3. A way to send withdrawals. That means a wallet's private key on a server, where anyone who breaks in can take everything. A payment provider does this, and step 2, without us holding the key
4. A short delay on orders, as explained below, or people with faster prices will use them to take real money

Never put a private key or recovery phrase in this project.

## Still to do

- Host it
- **Faster prices.** Everyone trades at the server's price, so nobody can look ahead. But someone with a quicker connection to the exchange can see a move a fraction of a second before the server does. Before real money, fill each order at the first price that arrives after it
- Names only go through a short filter. People need a way to report one
- Backups, and something that warns us when it stops

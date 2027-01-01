# The DualTrading server

It keeps the accounts, balances and results, makes the hidden charts, and decides who passes. Demo credits only. **The website doesn't use it yet.**

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.13 or newer. There's nothing else to install.

```bash
node server/main.js
```

It runs at `http://127.0.0.1:8787`, and only your computer can reach it. To test it:

```bash
node --test server/test.js
```

## Settings

Set these as environment variables where it's hosted.

| Name | What it does | If left out |
|---|---|---|
| `PORT` | The port to use | `8787` |
| `HOST` | `0.0.0.0` lets other computers reach it | `127.0.0.1`, this computer only |
| `DATABASE` | Where to keep the database file | `server/data/dualtrading.db` |
| `ORIGINS` | The websites allowed to use it, with commas between | The live site, and the preview on port 8124 |
| `TRUST_PROXY` | Set to `1` only if the host puts its own proxy in front, or people could dodge the login limits | Off |

## Hosting it

GitHub Pages can't run it. It needs a host that:

- runs Node.js all the time, as one copy. Two copies would not see each other's traders
- has a disk that survives restarts. Without one, every account and balance is lost
- gives it an `https` address. Passwords must never travel without it
- makes backups of the database

The whole repository has to be there, because the server reads the rules from `js/market.js`.

## The files

- `main.js`: the web addresses, limits and live connections
- `accounts.js`: names, passwords, staying logged in, and the demo wallet
- `arena.js`: waiting for others, larger evaluations, invites, and starting and ending matches
- `match.js`: one evaluation: its chart, orders, stops and results
- `store.js`: the database, and the only place money moves
- `rules.js`: takes the rules from `js/market.js`
- `test.js`: the tests

## Real deposits and withdrawals

They aren't here, on purpose. A database can write down that someone has $50. It can't see that crypto has arrived, and it can't send any. That takes:

1. Legal advice on charging fees, paying rewards and holding people's money. Checks on age and identity will probably be needed too
2. A way to know who paid. Each person needs their own deposit address, and something has to watch the blockchain and wait until each payment is final
3. A way to send withdrawals. That means a wallet's private key on a server, where anyone who breaks in can take everything. A payment provider does this, and step 2, without us holding the key
4. An end to the look-ahead problem below, or people will use it to take real money

Never put a private key or recovery phrase in this project.

## Still to do

- Connect the website to it
- **Look-ahead.** Everyone in a match gets the same chart at their own pace. Someone with two accounts, or a friend helping, can run ahead on one, candle by candle, and use what they saw on the other. Nothing a server does can stop that while paces differ. Before real money, everyone in a match has to move at the same pace
- Let people delete their account
- Names only go through a short filter. People need a way to report one
- Backups, and something that warns us when it stops

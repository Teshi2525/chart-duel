# Chart Duel

"Chart Duel" is a working name.

## Goals

A site where two traders put in equal stakes and trade the same hidden NQ chart against a timer. The better profit and loss wins both stakes. Each stake level has its own server, so players only meet others at that level.

**Today:** a practice version. One player against a bot, a computer-generated chart, and demo credits saved in the browser.

**Planned:** real opponents, accounts, real historical NQ charts, and a wallet with deposits and withdrawals.

### Before real opponents or real money

- This site is hosted on GitHub Pages, which only serves files. Matches, scores and balances need a separate server, because anything in the browser can be edited by the player.
- The server must send prices one at a time. If the browser has the whole chart, a player can look ahead.
- A site wallet means the site holds users' money, even if only users move it. Get legal advice on gambling, skill-gaming and money-transmission rules, and approval from a payment provider, before taking a deposit.
- Card and bank details belong with the payment provider. Never collect or store them here.
- Real NQ data needs a license that allows showing it to users.
- Do not add a deposit or withdrawal form that looks real but isn't.

## Pages

| Page | File | Purpose |
|---|---|---|
| Home | `index.html` | What it is and how a match works |
| Play | `play.html` | Pick a stake and length, trade, see the result. Also a free chart with no timer |
| Wallet | `wallet.html` | Demo balance and recent matches |
| Rules | `rules.html` | Match rules and scoring |

## Design choices

- Clean and simple, plenty of space, standard system fonts
- One accent color, deep blue. Green and red only for buy/sell and profit/loss
- Light and dark mode follow the visitor's device
- Every page must work on a phone
- The chart never shows a date or a price. Price labels are blank, indicators on the price show no values, and drawings show points, not prices
- The trading screen is laid out like TradingView and stays dark around the chart. The default chart is grey with black candles. Icons are our own (`ICONS` in `js/terminal.js`): don't copy TradingView's icons or logo
- Plain HTML, CSS and JavaScript. No build step
- Charts use TradingView Lightweight Charts 5.0.9 (Apache 2.0). Keep the TradingView credit in the footer. Changing version means updating the `integrity` value in `play.html`
- Do not add TradingView's Advanced Charts files to this repository. Its license does not allow publishing them, and this repository is public

## File layout

- `css/styles.css`: all styles. Colors are variables at the top
- `js/site.js`: header, menu, footer and demo wallet, used by every page
- `css/terminal.css`: the trading screen only
- `js/market.js`: generated market, timeframes, scoring and bot
- `js/ta.js`: indicator maths, also copied into the upload sandbox
- `js/chart.js`: the price chart, colors, and the saved chart setup
- `js/indicators.js`: built-in indicators, uploads and the sandbox
- `js/drawings.js`: drawing tools
- `js/terminal.js`: toolbars, menus and the indicator window
- `js/play.js`: lobby, match clock, orders and result
- `js/wallet.js`: Wallet page

To add a page: copy `rules.html`, change `data-page`, and add a line to `PAGES` in `js/site.js`.

## Uploaded indicators

People can upload JavaScript indicators, and files get shared between strangers. That code must only ever run in `Sandbox` in `js/indicators.js`: a worker inside a locked-down frame with no page, wallet or internet access. Never run it in the page, never add `allow-same-origin` to the frame, and always show names from it as plain text. Pine Script files are not supported.

## Who owns what

Both people can work on anything. Nobody owns a page permanently. While someone has an open branch or pull request that changes a file, that file is theirs until it is merged.

## Working rules

1. Pull the latest `main` before starting any work.
2. Do each task on a new branch, never directly on `main`.
3. Open a pull request for the other person to review.
4. Don't edit the other person's files without flagging it first. Before starting, check open pull requests with `gh pr list`. If one changes a file you need, stop and tell your user so they can talk to the other person.
5. Never commit passwords, API keys or personal information. Everything here is public, including old versions.

Push your branch and open a draft pull request early, so the other person can see which files you're changing.

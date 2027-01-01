# DualTrading

The repository and web address still use the old working name, `chart-duel`. Renaming them would break the live link, so ask both people first.

## Goals

A site where two traders put in equal stakes and trade the same hidden NQ chart against a timer. The better profit and loss wins both stakes. Each stake level has its own server, so players only meet others at that level.

**Today:** a practice version. One player against a named bot, a computer-generated chart, and demo credits saved in the browser.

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
| Entrance and menu | `index.html` | The koi opening, then the menu. `index.html#menu` skips the opening |
| Play | `play.html` | Pick a stake, length and preset, trade, see the result. Also a free chart with no timer |
| Settings | `settings.html` | Presets, indicators, drawing tools, chart, match and sound, with a live preview |
| Wallet | `wallet.html` | The piggy bank, adding demo credits, recent matches |
| Payment method | `payment.html` | Says payments aren't connected. No card or bank fields |
| Leaderboard | `leaderboard.html` | Your records and standing among the practice bots |
| Rules | `rules.html` | Match rules, scoring and rating |

## Design choices

- Japanese ink painting. The entrance is ink on paper, and everything after it is paper on ink. It does not follow the device's light or dark mode
- Loose on purpose: things are tilted, overlapping and hand-drawn. Words and buttons must still be easy to read
- Two koi form the yin-yang. Red is the seal color, for the main action and "you"
- Fonts: Ma Shan Zheng for display, Yuji Boku for the seal, Alegreya Sans for reading, system fonts on the trading screen
- All sound is made in the browser by `js/sound.js`. The choir is original: don't add music taken from a game or film. Browsers only allow sound after a click
- Respect the device's reduced motion setting
- Rivals are bots with made-up ratings. Always label them as bots, and never show invented people or results as real
- Every page must work on a phone
- The chart never shows a date or a price. Price labels are blank, indicators on the price show no values, and drawings show points, not prices
- The trading screen is laid out like TradingView and stays dark around the chart. The default chart is grey with black candles. Icons are our own (`ICONS` in `js/terminal.js`): don't copy TradingView's icons or logo
- Plain HTML, CSS and JavaScript. No build step
- Charts use TradingView Lightweight Charts 5.0.9 (Apache 2.0). Keep the TradingView credit in the footer. Changing version means updating the `integrity` value in `play.html` and `settings.html`
- Do not add TradingView's Advanced Charts files to this repository. Its license does not allow publishing them, and this repository is public

## File layout

- `css/styles.css`: shared styles. Colors are variables at the top
- `css/home.css`, `css/settings.css`, `css/pages.css`: entrance and menu, settings, and the other pages
- `css/terminal.css`: the trading screen
- `js/site.js`: header, footer, demo wallet, records, rating and rivals, used by every page
- `js/home.js`, `js/koi.js`, `js/sound.js`, `js/piggy.js`: entrance and menu, the painting, all sound, the piggy bank
- `js/market.js`: generated market, timeframes, stakes, scoring and bot
- `js/ta.js`: indicator maths, also copied into the upload sandbox
- `js/chart.js`: the price chart, saved setup (`Layout`) and `Presets`
- `js/indicators.js`: built-in indicators, uploads and the sandbox
- `js/drawings.js`: drawing tools
- `js/ui.js`: icons, buttons and pop-up menus
- `js/desk.js`: a chart with its indicators and windows, shared by the trading screen and settings
- `js/terminal.js`: the trading screen's toolbars, built on `desk.js`
- `js/play.js`: lobby, match clock, orders and result
- `js/settings.js`, `js/wallet.js`, `js/payment.js`, `js/leaderboard.js`: one page each

Scripts share one global scope, so two files on the same page can't use the same top-level name. Saved data keeps its old `chart-duel-` names so nobody loses their credits or setup.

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

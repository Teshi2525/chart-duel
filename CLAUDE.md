# DualTrading

The repository and web address still use the old working name, `chart-duel`. Renaming them would break the live link, so ask both people first.

## Goals

A prop-firm style evaluation. Two traders, or a group of 4, 6 or 10, each buy the same evaluation for a fee, and trade the same hidden NQ chart against a timer. Whoever makes the highest profit out of those who meet the rules passes, and gets a fixed reward. Traders are only compared with others on the same fee. Above $100 they choose the size.

**This is not gambling, and must not look or work like it.** The owner wants a skill evaluation, not a casino. See Evaluations below.

**Today:** a practice version. One trader compared with a named bot, a computer-generated chart, and an account, demo credits and DualPoints saved in the browser. People can also invite a friend by link, for demo credits.

**Planned:** real opponents for everyone, accounts on a server, real historical NQ charts, and a wallet with deposits and withdrawals.

### Before real opponents or real money

- This site is hosted on GitHub Pages, which only serves files. Matches, scores and balances need a separate server, because anything in the browser can be edited by the player.
- The server must send prices one at a time. If the browser has the whole chart, a player can look ahead.
- Calling it an evaluation doesn't decide whether the law sees it as gambling. Paying a fee for a chance at a reward can still count, and a lawyer will look at how much is luck, where the reward comes from, and the head-to-head part. Get that answer before charging a real fee.
- A site wallet means the site holds users' money, even if only users move it. Get legal advice on gambling, skill-gaming and money-transmission rules, and approval from a payment provider, before taking a deposit.
- Card and bank details belong with the payment provider. Never collect or store them here.
- Crypto needs its own legal advice and a provider too. Payments can't be reversed, so never show a wallet address or QR code until it's really connected.
- Real NQ data needs a license that allows showing it to users.
- Do not add a deposit or withdrawal form that looks real but isn't.
- Rewards for depositing, and screens that push someone who just failed to buy again, are areas gambling rules often cover. Include the DuelPass and the lose screen in that legal advice.
- Friend matches run in the two browsers, so either player could cheat. They must stay demo credits only. Real fees need the server to hold the chart and work out both scores.
- The accounts here only exist in one browser and protect nothing of value. Real ones need a server, password resets and a limit on login attempts.
- Everyone in a match gets the same chart at their own pace, so someone with two accounts can run ahead on one and use it on the other. Everyone must move at the same pace before real money.
- Names need checking on the server: taken names, rude names, and the limit of 3 changes.

## Pages

| Page | File | Purpose |
|---|---|---|
| Entrance and menu | `index.html` | The koi opening, then the menu, with your profile at the bottom right. `index.html#menu` skips the opening |
| Play | `play.html` | The Trade page. Log in, pick an evaluation and preset, or invite a friend, trade for 2 minutes, then the result. Also a free chart with no timer. `play.html#larger` is for evaluations over $100, and `play.html#friend=<code>` opens an invite |
| DuelPass | `duelpass.html` | The track of themes and badges, with a live preview of each, and how to earn DualPoints |
| Settings | `settings.html` | Themes, chart background, presets, indicators, drawing tools, match and sound, with a live preview |
| Wallet | `wallet.html` | The piggy bank, ways to add to it, recent matches. Only demo credits work. Card, bank transfer and crypto say they aren't connected, with no fields and no address |
| Leaderboard | `leaderboard.html` | Your records, name, badges and standing among the practice bots |
| Rules | `rules.html` | How to pass, fees and rewards, scoring and rating |
| Terms and Conditions | `terms.html` | What people agree to by entering, and privacy |

## Design choices

- The entrance is a Japanese ink painting: two koi form the yin-yang, ink on paper. The owner likes it as it is, and it looks the same in every theme
- Everything after the entrance should feel professional and luxurious: black lacquer, fine gold lines, serif lettering, lots of room. Don't bring back tilted or hand-drawn buttons. It does not follow the device's light or dark mode
- Fonts: Ma Shan Zheng for the name, Yuji Boku for the seal, Shippori Mincho for headings, menus and buttons, Alegreya Sans for reading, system fonts on the trading screen
- All music and sound is made in the browser by `js/sound.js` and `js/music.js`, and is original. Don't add music taken from a game, film, show or song. Browsers only allow sound after a click
- Respect the device's reduced motion setting
- Rivals are bots with made-up ratings. Always label them as bots, and never show invented people or results as real
- Every page must work on a phone
- The chart never shows a date or a price. Price labels are blank, indicators on the price show no values, and drawings, stops and targets show points or dollars, not prices
- The trading screen is laid out like TradingView and stays dark around the chart. The default background is the astronaut in space. Icons are our own (`ICONS` in `js/terminal.js`): don't copy TradingView's icons or logo
- Plain HTML, CSS and JavaScript. No build step
- Charts use TradingView Lightweight Charts 5.0.9 (Apache 2.0). Keep the TradingView credit in the footer. Changing version means updating the `integrity` value in `play.html`, `settings.html` and `duelpass.html`
- Do not add TradingView's Advanced Charts files to this repository. Its license does not allow publishing them, and this repository is public

## Themes

A theme changes the menu picture, colors, chart background, music, sound effects, stop and target labels, and the win and lose screens. There are six: Yin Yang, High seas, Deep space, Anime nights, Wall Street and Red samurai. Everyone starts with Yin Yang, and the rest unlock in the DuelPass in that order.

To add one, give it the same id in each of these: `THEMES` in `js/look.js`, its colors in `css/themes.css`, `SCENES` in `js/scenes.js`, `SCORES`, `EFFECTS` and `EFFECT_LEVELS` in `js/music.js`, and `THEMES` in `js/chart.js`. It also needs a tier in `js/pass.js`, a win and a lose scene in `FINISHES` in `js/finish.js` with styles in `css/finish.css`, a mark in `MARKS` in `js/brackets.js` with styles in `css/terminal.css`, and `art/<id>.webp` and `art/thumb-<id>.webp`.

**Keep every theme original.** No names, characters, logos, flags, costumes or music from a film, show, game or book, and no real person's name or face. Wall Street is an invented banker, High seas has its own flag, and the banknotes are our own design. The anime characters are adults, and stay fully clothed and non-sexual.

The pictures are drawn by the Python files in `art/source`, which need numpy, scipy, Pillow and Google Chrome. Run one, then `export.py`.

## Matches

Every match is 120 seconds (`MATCH_SECONDS` in `js/market.js`). Each trader goes through the same chart at their own pace, and switches between live and candle by candle during the match. The clock never stops. Don't bring back a pace or length choice before the match.

- A live market runs 2.5 times faster than real time (`TICK_MS`)
- A bot trades its own copy of the chart at its own speed, so it isn't held up by yours
- "Next candle" finishes one candle on the timeframe being shown, 5 minutes at most

## Accounts

`js/account.js`. Nobody plays without one. The username is the profile name. Only a salted hash of the password is kept, in this browser. Never store or send the password itself, and always say that the account only works in this browser.

## Server

`server/`, with its own [README](server/README.md). It has accounts, balances, matching, charts and scoring, in plain Node.js with nothing to install. It isn't hosted, and the website doesn't use it yet.

- The server decides everything. A page only says what it wants to do, and is only sent prices its trader has reached
- Its rules come from `js/market.js`. Stops and targets are in both `js/brackets.js` and `server/match.js`, and `RIVALS` in both `js/site.js` and `server/rules.js`. Change both, and the tests check they match
- Money only moves through `Store.move()`, in whole cents, and the record of it can't be edited
- Demo credits only. Don't add real deposits or withdrawals before the steps in its README are done. Never put a private key or recovery phrase in this project
- After changing it or `js/market.js`, run `node --test server/test.js`
- Never commit `server/data/`. It holds people's accounts

## Friend matches

`js/friends.js` for the match, and `js/relay.js` for the messages. Every page connects out to two free public MQTT relays (EMQX and HiveMQ), and every message goes through both. Messages are encrypted with a key made from the invite code. The inviter's page seats people, picks the seed and starts the match. After that, every page sends its score to all the others, so the match carries on if the inviter leaves. Bots fill empty spots in a group, and the seed decides everything they do, so each page sees the same ones.

- Show the fee and the reward, and get a yes from everyone, before every evaluation, including repeats
- Treat everything the other page sends as untrusted: check it, and show it as plain text
- Friend matches don't change the rating, so friends can't help each other climb
- Don't go back to direct connections (WebRTC or PeerJS) without a working TURN server. They fail between many networks, and PeerJS's own backup servers are gone
- The relays are free, with no promise to stay up. Move to our own server when there is one

## DuelPass

Tiers, points and badges are in `js/pass.js`. Finishing an evaluation earns 5 DP, passing 10 more, the first deposit each day 50, and a first withdrawal 20 (`Pass.withdrew()`, unused because there are no withdrawals). The whole pass is 1,000 DP.

- Themes and badges only. Never sell DP, and never let it make an evaluation easier
- Deposits count once a day because demo credits are free. Otherwise one person could finish the pass in a minute
- The preview on `duelpass.html` must never change someone's saved chart. It uses its own `Layout.data` and only saves through `wearTheme`
- The menu in the preview is the real `index.html?preview=<theme>` in a frame, so menu changes show up there by themselves
- Keep badge names friendly. No slurs, including slang ones

## Win and lose screens

`js/finish.js` breaks up a picture of the chart that was just traded, in the theme's own way, in time with its win or lose sound. The words are "Passed" and "Try Again", with a report of which rules were met. "New evaluation" is the main button, and its fee and reward are always written on it. Larger evaluations go back to their own page instead, so the size is agreed again. Changing the evaluation and the menu stay small, but never hide them. Never tell someone how close they came, which is a gambling trick to keep people paying. With reduced motion, the finished picture appears straight away.

## Evaluations

The numbers all come from `evaluationFor(fee, size)` in `js/market.js`. Each trader has a simulated account worth 100 times their fee. To pass: 5% profit, never down more than 4%, at least 3 trades, and ahead of the other trader if they did all that too. The payout is 20% of the profit target for each trader in the evaluation, so 40% one on one. The trader gets 95% of it and the firm keeps 5% (`SHARE`). Evaluations over $100 have easier rules, see below.

- A $20 evaluation is a $2,000 account: $100 target, $80 loss limit, $40 payout, $38 to the wallet. The payout still comes to exactly everyone's fees added together, so changing how it's worked out doesn't settle the gambling question
- `GROUPS` lists the group sizes. Only one trader passes in each. In a simulation of 600 evaluations against our bots, a simple trend method passed 33% of the time one on one, 24% with 4 traders, 16% with 6 and 10% with 10. Guessing passed 15%, 11%, 7% and 4%. So skill helps, but big groups pay out rarely, which looks more like a prize draw. Letting several places pass would help
- A contract is worth $1 a point for every $1,000 in the account, so every size is equally hard. At NQ's $20 a point, small accounts would pass or fail on one small move
- Losing more than 4% stops someone's trading, but not the timer. They wait for it to end to see the result
- Say fee, reward, pass, evaluation and trader. Don't say stake, pot, bet, wager, odds, win or winner to visitors
- The reward is set by the fee and group size alone, and shown before buying. Never pay it out of the other trader's fee, and never make it depend on their loss
- Someone who meets the rules passes if nobody else does. One leaving never hands the other a pass
- `rules.html` and `terms.html` promise all of this. If a number or rule changes, change them in the same pull request
- Before changing these numbers, check that skill still matters. In a simulation of 6,000 evaluations on our chart, a simple trend-following method passed the three rules 38% of the time with 2 contracts, and guessing passed 19%. At five times the length (1,500 evaluations) it was 58% against 20%. So 2 minutes still leaves a lot to luck. Longer, or several rounds, would test skill better

### Larger evaluations

For any whole fee over $100. Each trader gives the size they want and the smallest they'd take, and both get the largest that suits them both (`agreedFee` in `js/market.js`). Someone who wants one exact size gives the same number twice.

- To pass: 5% profit, at least 1 trade, and ahead of the other trader if they did both too. There is no loss limit (`loss` is `null`), so the simulated account can go below zero. The owner asked for this. `HIGH_FROM` in `js/market.js` is where these rules start
- In a simulation of 800 of these against our bots, a simple trend method passed 36% of the time with 2 contracts and 70% with 10. One random trade, held to the end, passed 22% with 2 and 44% with 10. With nothing to stop it, a guess at full size does well, which makes luck count for more. Settle this before real money
- Always show the exact fee, the reward and what's left in the wallet, and ask for a yes, before charging the fee
- The people waiting are practice bots with made-up sizes
- With real opponents, the server must match the sizes and charge both fees at the same moment

## Terms

People agree by clicking to enter, and the agreement is remembered in their browser. `js/look.js` sends anyone who hasn't agreed back to the entrance, except on pages whose `look.js` tag has `data-open` (entrance, rules, terms).

- When `terms.html` changes in a way that matters, change its date and `Terms.VERSION` in `js/look.js`, so everyone is asked again
- Keep it true. If the site starts collecting data, using a new outside service or handling money, update the terms first
- It was written without a lawyer. Have one review it before real opponents or real money

## File layout

- `css/styles.css`: shared styles
- `css/themes.css`: each theme's colors, and how the painted scenes move
- `css/home.css`, `css/settings.css`, `css/pages.css`: entrance and menu, settings, and the other pages
- `css/terminal.css`: the trading screen, and the stop and target labels
- `css/finish.css`, `css/duelpass.css`: the win and lose screens, and the DuelPass page
- `js/site.js`: header, footer, demo wallet, records, rating and rivals, used by every page
- `js/pass.js`: DualPoints, tiers, badges and your profile. Runs in the head of every page, before `look.js`
- `js/look.js`: the chosen theme, your own chart picture, and agreeing to the terms. Runs in the head of every page
- `js/scenes.js`: the painted backgrounds and what drifts through them
- `js/sound.js`, `js/music.js`: the sound switch, choir and drum; every theme's music and effects
- `js/home.js`, `js/koi.js`, `js/piggy.js`: entrance and menu, the koi, the piggy bank
- `art/`: the finished pictures. `art/source/` draws them
- `js/market.js`: generated market, timeframes, fees, rewards, pass rules, scoring and bot
- `js/ta.js`: indicator maths, also copied into the upload sandbox
- `js/chart.js`: the price chart, saved setup (`Layout`) and `Presets`
- `js/indicators.js`: built-in indicators, uploads and the sandbox
- `js/drawings.js`: drawing tools
- `js/ui.js`: icons, buttons and pop-up menus
- `js/desk.js`: a chart with its indicators and windows, shared by the trading screen and settings
- `js/terminal.js`: the trading screen's toolbars, built on `desk.js`
- `js/account.js`, `js/friends.js`, `js/relay.js`: accounts, playing a friend by link, and the messages between the two
- `js/play.js`: lobby, match clock, pace, orders and result
- `js/brackets.js`: your position on the chart, with the stop loss and take profit you can drag
- `js/finish.js`: the win and lose screens
- `js/badges.js`, `js/profile.js`: the badge drawings, and the profile banner and hub on the menu
- `js/larger.js`: evaluations over $100
- `js/settings.js`, `js/wallet.js`, `js/leaderboard.js`, `js/duelpass.js`: one page each

Scripts share one global scope, so two files on the same page can't use the same top-level name. Saved data keeps its old `chart-duel-` names so nobody loses their credits or setup.

To add a page: copy `rules.html`, change `data-page`, and add a line to `PAGES` in `js/site.js`.

**After changing anything in `js/` or `css/`, run `python3 tools/stamp.py` before committing.** It updates the `?v=` codes in the pages. Without it, browsers can mix a saved old script with a new one, which once left people stuck on the entrance. New pages need it too.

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

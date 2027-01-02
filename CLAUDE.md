# DualTrading

The repository and web address still use the old working name, `chart-duel`. Renaming them would break the live link, so ask both people first.

## Goals

A prop-firm style evaluation. Two traders, or a group of 4, 6 or 10, each buy the same evaluation for a fee, and trade the same live NAS100 or Bitcoin price against a timer. Whoever makes the highest profit out of those who meet the rules passes, and gets a fixed reward. Traders are only compared with others on the same fee. Above $100 they choose the size.

**This is not gambling, and must not look or work like it.** The owner wants a skill evaluation, not a casino. See Evaluations below.

**Today:** evaluations are closed, and there is no money on the site, real or pretend. The owner asked for that on January 2, 2027. Visitors get the free practice chart, accounts, themes, settings, the leaderboard and the rules. It's in two places: Cloudflare (https://dualtrading.dualtrading.workers.dev), which uses our server for accounts, and GitHub Pages, which keeps everything in the browser. See Opening evaluations below.

**Planned:** real opponents for everyone, accounts on a server, and a wallet with deposits and withdrawals.

### Before real opponents or real money

- This site is hosted on GitHub Pages, which only serves files. Matches, scores and balances need a separate server, because anything in the browser can be edited by the player.
- Live prices stop anyone looking ahead, but someone with a faster feed can still see a move first. The server has to fill orders at its own price, slightly after they arrive.
- Calling it an evaluation doesn't decide whether the law sees it as gambling. Paying a fee for a chance at a reward can still count, and a lawyer will look at how much is luck, where the reward comes from, and the head-to-head part. Get that answer before charging a real fee.
- A site wallet means the site holds users' money, even if only users move it. Get legal advice on gambling, skill-gaming and money-transmission rules, and approval from a payment provider, before taking a deposit.
- Card and bank details belong with the payment provider. Never collect or store them here.
- Crypto needs its own legal advice and a provider too. Payments can't be reversed, so never show a wallet address or QR code until it's really connected.
- Check that Hyperliquid allows its prices in a paid product, and its rules on who may use it. Ask the lawyer too: paying people on short moves in real prices can be treated as a regulated financial product.
- Do not add a deposit or withdrawal form that looks real but isn't. The private checkout is the one place for pretend payments. Every button there that seems to move money says "test", and it must never ask for an address, a card or a key.
- Rewards for depositing, and screens that push someone who just failed to buy again, are areas gambling rules often cover. Include the DuelPass and the lose screen in that legal advice.
- Friend matches run in the two browsers, so either player could cheat. They must stay demo credits only. Real fees need the server to hold the chart and work out both scores.
- The accounts here only exist in one browser and protect nothing of value. Real ones need a server, password resets and a limit on login attempts.
- Two accounts run by one person could take opposite sides, so one always does well. Look out for that before real money.
- Names need checking on the server: taken names, rude names, and the limit of 3 changes.

## Pages

| Page | File | Purpose |
|---|---|---|
| Entrance and menu | `index.html` | The koi opening, then the menu, with your profile at the bottom right. `index.html#menu` skips the opening |
| Play | `play.html` | The Trade page. While evaluations are closed it says so, and offers the made-up practice chart, with `play.html#log-in` to log in. Once open: pick an evaluation and preset, or invite a friend, trade live prices until the time runs out, then the result. `play.html#larger` is for evaluations over $100, and `play.html#friend=<code>` opens an invite |
| DuelPass | `duelpass.html` | The track of themes and badges, with a live preview of each, and how to earn DualPoints |
| Settings | `settings.html` | Themes, chart background, presets, indicators, drawing tools, match and sound, with a live preview |
| Wallet | `wallet.html` | Says it isn't open yet, and nothing links to it. Once real money is switched on, customers add and take out money here. It uses `js/checkout.js`, like the test page |
| Test checkout | `checkout.html` | Private, and switched off (`CASH_MODE` in `server/cloudflare/wrangler.jsonc`), so the Cloudflare build leaves it out. Adding, using and taking out test money, and the owner's books |
| Leaderboard | `leaderboard.html` | Your records, name, badges and standing among the practice bots |
| Rules | `rules.html` | How to pass, fees and rewards, scoring and rating |
| Terms and Conditions | `terms.html` | What people agree to by entering |
| Privacy Policy, Cookie Policy | `privacy.html`, `cookies.html` | What is kept, where, why and for how long, and what's saved in the browser |
| Not available here | `blocked.html` | What visitors in Malaysia get, with a way in for testers |

## Design choices

- The entrance is a Japanese ink painting: two koi form the yin-yang, ink on paper. The owner likes it as it is, and it looks the same in every theme
- Everything after the entrance should feel professional and luxurious: black lacquer, fine gold lines, serif lettering, lots of room. Don't bring back tilted or hand-drawn buttons. It does not follow the device's light or dark mode
- Fonts: Ma Shan Zheng for the name, Yuji Boku for the seal, Shippori Mincho for headings, menus and buttons, Alegreya Sans for reading, system fonts on the trading screen
- All music and sound is made in the browser by `js/sound.js` and `js/music.js`, and is original. Don't add music taken from a game, film, show or song. Browsers only allow sound after a click
- Respect the device's reduced motion setting
- Rivals are bots with made-up ratings. Always label them as bots, and never show invented people or results as real
- Every page must work on a phone
- Live charts show the price, and the time in New York. The made-up practice chart shows neither, so nobody takes it for a real price
- The trading screen is laid out like TradingView and stays dark around the chart. The default background is the astronaut in space. Icons are our own (`ICONS` in `js/terminal.js`): don't copy TradingView's icons or logo
- Plain HTML, CSS and JavaScript. No build step
- Charts use TradingView Lightweight Charts 5.0.9 (Apache 2.0). Keep the TradingView credit in the footer. Changing version means updating the `integrity` value in `play.html`, `settings.html` and `duelpass.html`
- Do not add TradingView's Advanced Charts files to this repository. Its license does not allow publishing them, and this repository is public

## Themes

A theme changes the menu picture, colors, chart background, music, sound effects, stop and target labels, and the win and lose screens. There are six: Yin Yang, High seas, Deep space, Anime nights, Wall Street and Red samurai. Everyone starts with Yin Yang, and the rest unlock in the DuelPass in that order.

To add one, give it the same id in each of these: `THEMES` in `js/look.js`, its colors in `css/themes.css`, `SCENES` in `js/scenes.js`, `SCORES`, `EFFECTS` and `EFFECT_LEVELS` in `js/music.js`, and `THEMES` in `js/chart.js`. It also needs a tier in `js/pass.js`, a win and a lose scene in `FINISHES` in `js/finish.js` with styles in `css/finish.css`, a mark in `MARKS` in `js/brackets.js` with styles in `css/terminal.css`, and `art/<id>.webp` and `art/thumb-<id>.webp`.

**Keep every theme original.** No names, characters, logos, flags, costumes or music from a film, show, game or book, and no real person's name or face. Wall Street is an invented banker, High seas has its own flag, and the banknotes are our own design. The anime characters are adults, and stay fully clothed and non-sexual.

The pictures are drawn by the Python files in `art/source`, which need numpy, scipy, Pillow and Google Chrome. Run one, then `export.py`.

## Opening evaluations

`OPEN` in `js/pass.js` is the one switch, for the pages and the server. While it's `false`, the server refuses everything that leads to an evaluation (`EVALUATING` in `server/app.js`), new accounts get no credits, and the pages hide fees, balances, the wallet and the piggy bank. The code for evaluations is all still here, and the tests still cover it.

**Don't just switch it on.** Underneath, fees and rewards still move as `demo` credits, which the owner doesn't want back. Before opening:

- Do the steps under "Real deposits and withdrawals" in the server's README, and build the wallet
- Decide what fees are paid with, and take out what's left of `demo` credits
- Check the `open-only` wording in `rules.html`, `terms.html`, `privacy.html` and `index.html`, which takes over from `soon-only` when `OPEN` is on. The lawyer reads it first, in the private review copy (see the server's README), and hasn't approved it yet. Update `cookies.html` too

## Matches

Evaluations use real prices, as they happen, from Hyperliquid's public feed (`js/live.js`). It needs no key. NAS100 there is a contract that follows the Nasdaq 100, not the index: always say so where it's explained. TickDuel uses the same feed with its own code.

How long one lasts goes by the day in New York when it starts (`timingFor` in `js/market.js`):

| Fee | Monday to Friday | Saturday and Sunday |
|---|---|---|
| $5 to $25 | 2 minutes | 5 minutes |
| $50 and $100 | 20 minutes | 60 minutes |
| Over $100 | 9:30 AM to 3:50 PM | 9:30 AM to 4:00 PM |

- None over $100 start in the last hour. US market holidays count as normal days
- Everyone has the same price at the same moment. Candle by candle and the 2.5x speed are only on the made-up practice chart
- On our server, orders, moved stops and targets, and asking to end all wait half a second, then use the price of that moment (`DELAY` in `server/match.js`). `rules.html` promises it. Don't add a way round it
- Nobody can trade on a price older than 10 seconds. Missed minutes are filled in and played back, so stops and limits still happen. If the last prices can't be recovered, the fee comes back
- Seconds before you opened the page aren't published, so a match opens on 1m when the short timeframes are empty
- An evaluation against bots is saved in the browser (`Running` in `js/play.js`), so closing the page doesn't lose it. Only one tab can have it open. Friend matches need the page open

## Accounts

`js/account.js`. Nobody plays without one. The username is the profile name. Only a salted hash of the password is kept, in this browser. With a server the account is there instead and works anywhere: the password is sent to it over https when someone logs in, and never kept in the browser. A new account gets a recovery code, shown once, because there's no email to send a reset to.

## Server

`server/`, with its own [README](server/README.md). It has accounts, balances, matching, live prices, scoring and a private checkout, in plain JavaScript with nothing to install. It runs in Node.js, or on Cloudflare from `server/cloudflare/`. It's live on Cloudflare at https://dualtrading.dualtrading.workers.dev since January 2, 2027. The private checkout is switched off. Its two codes, which also let people in from Malaysia, are set with `wrangler secret put`, by the owner only.

**On Cloudflare** the website comes along, already switched to it, and the README has the steps. `app.js` is shared by both ways of running it, so keep anything that only works in Node.js in `main.js`, `file.js` or `website.js`.

**Switching the GitHub copy to it:** put its address in `SERVER` in `js/online.js` and run the stamp. Empty means no server, and everything stays in the browser. Both must keep working until the server has been live for a while.

- `js/online.js` (`Online`) talks to it and keeps the last account numbers, so pages draw at once. `Wallet`, `Pass`, `Profile` and `Account` only show what it says when `Online.on`
- `js/remote.js` (`Remote`) runs an evaluation from it, and follows wherever the server says you are. It uses the same trading screen and results as `js/play.js`, with `match.online` set
- Wording that depends on it has the class `online-only` or `offline-only`. `terms.html` and `rules.html` have both versions, so keep both true. Switching on asks everyone to agree again
- To try it here: run `node server/main.js`, and open the site on port 8124 with `play.html?server=http://127.0.0.1:8787`. That only works on a local copy, so a link can't send someone's password elsewhere
- Nobody's browser credits, DualPoints or records move over, because anyone could have edited them. Everyone starts fresh

- The server decides everything. A page only says what it wants to do, and trades at the server's own price
- Its rules come from `js/market.js`, and its prices from `js/live.js`, which can't touch the page for that reason. Stops and targets are in both `js/brackets.js` and `server/match.js`, and `RIVALS` in both `js/site.js` and `server/rules.js`. Tiers and points come from `js/pass.js`. Change both, and the tests check they match
- Money only moves through `Store.move()`, in whole cents, and the record of it can't be edited
- Real money is `CASH_MODE` `live`, and it's locked: `server/launch.js` has to be filled in with what the owners have confirmed, and `REAL` in `server/request.js` needs a real network. Never fill either in with guesses, and only add the network after every other step in the server's README
- There are two kinds of money, `demo` and `cash`, and they never mix. `cash` is the private checkout's test money (`server/cash.js`). It's only used between people, never against bots
- `server/request.js` takes payments and prepares withdrawals through Request Network, on its Sepolia practice network only, where coins are worth nothing. It refuses any other network, except in `own` mode: a private copy that only the owner's code opens, for the owners' own real USDC on Base. The owner asked for it on January 2, 2027. Never give anyone else a way into it. Don't change that before the steps in the server's README are done. Money is only added after asking Request Network directly (`Cash.settle()`), never because a message or a page said so. Withdrawals only go back to the wallet that paid, and the owner signs them by hand
- Nothing real for customers. Don't add real deposits or withdrawals before the steps in its README are done. Never put a private key or recovery phrase in this project
- `tools/connect-request.sh` saves the two things Request Network gives the owner, for trying it on a Mac. Never ask for them in chat
- After changing it, `js/market.js`, `js/live.js`, `js/pass.js` or `js/brackets.js`, run `node --test server/test.js`
- Never commit `server/data/`. It holds people's accounts

## Friend matches

Up to $100 only. `js/friends.js` for the match, and `js/relay.js` for the messages. Every page connects out to two free public MQTT relays (EMQX and HiveMQ), and every message goes through both. Messages are encrypted with a key made from the invite code. The inviter's page seats people, picks the market and starts the match. Each page gets live prices for itself. After that, every page sends its score to all the others, so the match carries on if the inviter leaves. Bots fill empty spots in a group, and the seed decides everything they do, so each page sees the same ones. The inviter's page sends the bots' final results, so every page agrees on who passed.

- Show the fee and the reward, and get a yes from everyone, before every evaluation, including repeats
- Treat everything the other page sends as untrusted: check it, and show it as plain text
- Friend matches don't change the rating, so friends can't help each other climb
- Don't go back to direct connections (WebRTC or PeerJS) without a working TURN server. They fail between many networks, and PeerJS's own backup servers are gone
- The relays are free, with no promise to stay up. With a server, `js/remote.js` runs invites instead and none of this is used

## DuelPass

Tiers, points and badges are in `js/pass.js`. Finishing an evaluation earns 5 DP, passing 10 more, and a first withdrawal 20 (`Pass.withdrew()`, unused because there are no withdrawals). The whole pass is 1,000 DP. Nobody can earn any while evaluations are closed.

- Themes and badges only. Never sell DP, and never let it make an evaluation easier
- Adding money never earns DP. It used to, with demo credits
- The preview on `duelpass.html` must never change someone's saved chart. It uses its own `Layout.data` and only saves through `wearTheme`
- The menu in the preview is the real `index.html?preview=<theme>` in a frame, so menu changes show up there by themselves
- Keep badge names friendly. No slurs, including slang ones

## Win and lose screens

`js/finish.js` breaks up a picture of the chart that was just traded, in the theme's own way, in time with its win or lose sound. The words are "Passed" and "Try Again", with a report of which rules were met. "New evaluation" is the main button, and its fee and reward are always written on it. Larger evaluations go back to their own page instead, so the size is agreed again. Changing the evaluation and the menu stay small, but never hide them. Never tell someone how close they came, which is a gambling trick to keep people paying. With reduced motion, the finished picture appears straight away.

## Evaluations

The numbers all come from `evaluationFor(fee, size)` in `js/market.js`. Each trader has a simulated account worth 100 times their fee. To pass: 5% profit, never down more than 4%, at least 3 trades, and ahead of the other trader if they did all that too. The reward is 19% of the profit target for each trader in the evaluation, so 38% one on one. If several tie for it, they split 20% for each trader instead (`REWARD` and `TIED`). Evaluations over $100 have easier rules, see below.

- A $20 evaluation is a $2,000 account: $100 target, $80 loss limit, $38 reward
- **The firm pays the reward itself.** It isn't made of fees and there's no cut taken from it, so don't bring back a split such as 95/5. In the private checkout that's how the money really moves: the owner fills a reward fund, fees never go into it, and an evaluation can't start until its reward is set aside (`fund` in `server/store.js`). Keep that true with real money too, or `rules.html` and `terms.html` would be false
- The amounts didn't change, so a reward still equals everyone's fees less 5%. Whether paying it from a separate fund is enough is a question for the lawyer
- `GROUPS` lists the group sizes. Only one trader passes in each. On the old made-up chart, in a simulation of 600 evaluations against our bots, a simple trend method passed 33% of the time one on one, 24% with 4 traders, 16% with 6 and 10% with 10. Guessing passed 15%, 11%, 7% and 4%. So skill helps, but big groups pay out rarely, which looks more like a prize draw. Letting several places pass would help
- What a point is worth comes from `swing` in `MARKETS`: the usual move over that length, with 2 contracts, makes the profit target. Measured in December 2026, from under a month of weekends, so measure again now and then
- Losing more than 4% stops someone's trading, but not the timer. They wait for it to end to see the result
- Say fee, reward, pass, evaluation and trader. Don't say stake, pot, bet, wager, odds, win or winner to visitors
- The reward is set by the fee and group size alone, and shown before buying. Never pay it out of the other trader's fee, and never make it depend on their loss
- Someone who meets the rules passes if nobody else does. One leaving never hands the other a pass
- `rules.html` and `terms.html` promise all of this. If a number or rule changes, change them in the same pull request
- **Luck decides most of it on real prices.** In a simulation on real NAS100 and Bitcoin prices from late 2026, a simple trend method passed no more often than guessing: about 6% to 18% of the time for both over 20 minutes, and 15% to 44% in a whole session with no loss limit, more with more contracts. On the old made-up chart the same kind of method passed twice as often as guessing, because that chart was built with trends. A good trader may do better than this method, but nothing here shows it. Settle this before real money, because how much is luck is what a lawyer will ask

### Larger evaluations

For any whole fee over $100. Each trader gives the size they want and the smallest they'd take, and both get the largest that suits them both (`agreedFee` in `js/market.js`). Someone who wants one exact size gives the same number twice.

- To pass: 5% profit, at least 1 trade, and ahead of the other trader if they did both too. There is no loss limit (`loss` is `null`), so the simulated account can go below zero. The owner asked for this. `HIGH_FROM` in `js/market.js` is where these rules start
- On the old made-up chart, in a simulation of 800 of these against our bots, a simple trend method passed 36% of the time with 2 contracts and 70% with 10. One random trade, held to the end, passed 22% with 2 and 44% with 10. With nothing to stop it, a guess at full size does well, which makes luck count for more. Settle this before real money
- Always show the exact fee, the reward and what's left in the wallet, and ask for a yes, before charging the fee
- The people waiting are practice bots with made-up sizes
- They run until the session ends. Nobody sees another trader's balance until it's over, and the server never sends it
- Either trader can ask to end early (`Ending` in `js/play.js`, `askToEnd` in `server/match.js`). They confirm twice, their trade closes and they can't trade again. It ends when the other accepts, or after 60 minutes (`END_WAIT`), or with the session
- With real opponents, the server must match the sizes and charge both fees at the same moment

## Terms

People agree by clicking to enter, and the agreement is remembered in their browser. `js/look.js` sends anyone who hasn't agreed back to the entrance, except on pages whose `look.js` tag has `data-open` (entrance, rules, terms).

- When `terms.html` changes in a way that matters, change its date and `Terms.VERSION` in `js/look.js`, so everyone is asked again
- Only `privacy.html` and `cookies.html` say what is stored. Don't describe it in `terms.html` too, or the two will end up disagreeing
- Wording for one copy of the site starts by naming it ("On the main site", "On the GitHub copy"), because people read the whole file and not just what's on screen. The Cloudflare build takes the other copy's wording out
- If the site stores something new, or uses a new outside service, add it to both policies in the same pull request
- Keep it true. If the site starts collecting data, using a new outside service or handling money, update the terms first
- It was written without a lawyer. Have one review it before real opponents or real money

## Countries

Closed in Malaysia since January 2, 2027, until the owner says otherwise. `server/access.js` holds the list, and `server/cloudflare/worker.js` checks where each visit comes from. The owner and invited testers there get in by entering a checkout code once, which lasts a year for the owner's and 30 days for the other. The GitHub copy goes by the device's time zone (`Closed` in `js/look.js`), and has no way in. A copy on your own computer isn't blocked, except through `wrangler dev`. Blocking visitors doesn't settle what the law asks of the people running the site.

## File layout

- `css/styles.css`: shared styles
- `css/themes.css`: each theme's colors, and how the painted scenes move
- `css/home.css`, `css/settings.css`, `css/pages.css`: entrance and menu, settings, and the other pages
- `css/terminal.css`: the trading screen, and the stop and target labels
- `css/finish.css`, `css/duelpass.css`: the win and lose screens, and the DuelPass page
- `js/site.js`: header, footer, balances, records, rating and rivals, used by every page
- `js/online.js`: the link to our server. Runs first in the head of every page
- `js/pass.js`: DualPoints, tiers, badges and your profile. Runs in the head of every page, before `look.js`
- `js/look.js`: the chosen theme, your own chart picture, and agreeing to the terms. Runs in the head of every page
- `js/scenes.js`: the painted backgrounds and what drifts through them
- `js/sound.js`, `js/music.js`: the sound switch, choir and drum; every theme's music and effects
- `js/home.js`, `js/koi.js`, `js/piggy.js`: entrance and menu, the koi, the piggy bank
- `art/`: the finished pictures. `art/source/` draws them
- `js/live.js`: live prices from Hyperliquid, for the website and the server
- `js/market.js`: markets, times, the made-up practice market, timeframes, fees, rewards, pass rules, scoring and bot
- `js/ta.js`: indicator maths, also copied into the upload sandbox
- `js/chart.js`: the price chart, saved setup (`Layout`) and `Presets`
- `js/indicators.js`: built-in indicators, uploads and the sandbox
- `js/drawings.js`: drawing tools
- `js/ui.js`: icons, buttons and pop-up menus
- `js/desk.js`: a chart with its indicators and windows, shared by the trading screen and settings
- `js/terminal.js`: the trading screen's toolbars, built on `desk.js`
- `js/account.js`, `js/friends.js`, `js/relay.js`: accounts, playing a friend by link, and the messages between the two
- `js/play.js`: lobby, match clock, orders, ending early, coming back to a match, and result
- `js/remote.js`: evaluations run by our server
- `js/brackets.js`: your position on the chart, with the stop loss and take profit you can drag
- `js/finish.js`: the win and lose screens
- `js/badges.js`, `js/profile.js`: the badge drawings, and the profile banner and hub on the menu
- `js/larger.js`: evaluations over $100
- `js/blocked.js`: the testers' code on the blocked page
- `js/settings.js`, `js/checkout.js`, `js/leaderboard.js`, `js/duelpass.js`: one page each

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

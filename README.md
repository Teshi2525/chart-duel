# DualTrading

Trading evaluations on live NAS100 and Bitcoin prices, where two traders are judged on the same market by the same rules. This is a practice version with demo credits and no real money.

## Set up (once)

1. Accept the invitation to this repository, from your email or at https://github.com/notifications.
2. Install [git](https://git-scm.com/downloads) and the [GitHub CLI](https://cli.github.com).
3. Sign in, choosing GitHub.com, HTTPS, then your web browser:
   ```bash
   gh auth login
   ```
4. Tell git who you are. This is public, so use the private `@users.noreply.github.com` address from https://github.com/settings/emails.
   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "your-noreply-address"
   ```
5. On this repository's GitHub page, click **Code**, copy the HTTPS link, and download the project:
   ```bash
   git clone PASTE-THE-LINK-HERE
   ```
6. Open that folder in Claude Code. It reads our working rules from `CLAUDE.md`.

## See the site on your computer

Open `index.html` in your browser. You need to be online for the chart and fonts to load.

## Two versions

The site holds two versions side by side. Each has a switch to the other, and the address opens the one you used last. New visitors see TickDuel first; to change that, edit `FIRST` in `js/version.js`.

- **DualTrading**: every file outside the `tickduel` folder.
- **TickDuel**: the `tickduel` folder. Press "Invite a friend to this match" and send the link to play each other live. Everyone else there is a bot, and play money is saved on that device. The match runs on the page of whoever sent the invite, so that page has to stay open. The two browsers find each other through the free PeerJS service. It can't be opened as a file: run `python3 -m http.server` in this folder, then open http://localhost:8000.

## Make a change

Tell Claude Code what you want, for example:

> Pull the latest main, start a new branch, and add a sound when a trade closes. Open a pull request when it's done.

The other person reviews and approves the pull request on GitHub. Once it's merged, the live site updates within a few minutes.

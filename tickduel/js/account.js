import { $, h, money, pnlText, tone, toast } from './dom.js';
import { S } from './state.js';
import { api, reconnect, LOCAL } from './net.js';

const dialog = $('#dialog');
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

export function openWindow(title, ...body) {
  dialog.replaceChildren(h('div', { class: 'dlg-head' }, h('h2', {}, title), h('button', { class: 'btn', onclick: () => dialog.close() }, 'Close')), ...body.filter(Boolean));
  if (!dialog.open) dialog.showModal();
  return dialog;
}

export function signIn(mode = 'register') {
  const fresh = LOCAL || mode === 'register';
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const btn = $('button.volt', form);
      btn.disabled = true;
      try {
        const { user } = await api(fresh ? 'register' : mode, { name: f.get('name'), password: f.get('password') });
        S.user = user;
        dialog.close();
        renderAccount();
        reconnect();
        toast(fresh ? `You're in. ${money(user.balance)} in play money is yours.` : `Welcome back, ${user.name}`);
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    },
  },
  h('label', {}, 'Player name', h('input', { name: 'name', required: true, minlength: 3, maxlength: 16, pattern: '[A-Za-z0-9_]+', title: 'Letters, numbers and underscores', autocomplete: 'username' })),
  !LOCAL && h('label', {}, 'Password', h('input', { name: 'password', type: 'password', required: true, minlength: fresh ? 8 : 1, autocomplete: fresh ? 'new-password' : 'current-password' })),
  err,
  h('button', { class: 'btn volt' }, LOCAL ? 'Start playing' : fresh ? 'Create account' : 'Sign in'),
  !LOCAL && h('button', { type: 'button', class: 'link', onclick: () => signIn(fresh ? 'login' : 'register') }, fresh ? 'I already have an account' : 'Create a new account'));
  openWindow(fresh ? 'Pick your name' : 'Sign in', fresh && h('p', { class: 'mute', style: 'margin-bottom:14px' }, LOCAL ? 'You start with $100,000 in play money, saved in this browser. No account, no password.' : 'You start with $100,000 in play money. No deposit, no email.'), form);
  $('input', form).focus();
}

async function act(path, body, done) {
  try {
    const { user } = await api(path, body);
    S.user = user;
    renderAccount();
    profile();
    toast(done);
  } catch (e) { toast(e.message); }
}
const date = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export function profile() {
  const u = S.user;
  const limit = (name, label, v) => h('label', {}, label, h('input', { name, type: 'number', min: 0, step: 1, inputmode: 'numeric', placeholder: 'No limit', value: v === null ? null : v / 100 }));
  const limits = h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(limits);
      const cents = (k) => (f.get(k) === '' ? null : Math.round(Number(f.get(k)) * 100));
      act('limits', { maxStake: cents('max'), lossLimit: cents('loss') }, 'Limits saved');
    },
  },
  h('div', { class: 'pair' }, limit('max', 'Most per match ($)', u.maxStake), limit('loss', 'Most lost in 24 hours ($)', u.lossLimit)),
  u.pending && h('p', { class: 'mute' }, `Your looser limits start ${date(u.pending.at)}.`),
  h('button', { class: 'btn' }, 'Save limits'));

  const days = h('select', { 'aria-label': 'Length of break' }, [[1, '24 hours'], [7, '7 days'], [30, '30 days'], [180, '6 months']].map(([v, t]) => h('option', { value: v }, t)));
  const history = h('div', { class: 'scroll' }, h('p', { class: 'empty' }, 'Loading…'));
  openWindow(u.name,
    h('div', { class: 'stats' },
      h('div', {}, h('b', { class: 'num' }, `${u.stats.won} / ${u.stats.played}`), h('span', { class: 'mute' }, 'Matches won')),
      h('div', {}, h('b', { class: `num ${tone(u.stats.net)}` }, pnlText(u.stats.net)), h('span', { class: 'mute' }, 'Net winnings')),
      h('div', {}, h('b', { class: 'num' }, money(u.balance)), h('span', { class: 'mute' }, 'Balance'))),
    u.canTopUp && h('button', { class: 'btn volt', style: 'margin-top:16px', onclick: () => act('topup', {}, 'Topped up to $10,000') }, 'Top up to $10,000'),
    h('div', { class: 'block' }, h('h3', {}, 'Match history'), history),
    h('div', { class: 'block' }, h('h3', {}, 'Your chart'), h('p', { class: 'mute', style: 'margin-bottom:12px' }, 'Colours, templates, indicators and drawing tools for every match.'), h('a', { class: 'btn', href: '#/chart', onclick: () => dialog.close() }, 'Chart settings')),
    h('div', { class: 'block' }, h('h3', {}, 'Your limits'), h('p', { class: 'mute', style: 'margin-bottom:12px' }, 'Tighter limits apply now. Looser ones take 24 hours.'), limits),
    h('div', { class: 'block' }, h('h3', {}, 'Take a break'),
      u.excludedUntil
        ? h('p', {}, `You can play staked matches again ${date(u.excludedUntil)}.`)
        : [h('p', { class: 'mute', style: 'margin-bottom:12px' }, "Blocks staked matches. You can't undo it early."),
          h('div', { class: 'pair' }, days, h('button', {
            class: 'btn',
            onclick: (e) => {
              if (e.target.dataset.sure) act('exclude', { days: Number(days.value) }, 'Your break has started');
              else { e.target.dataset.sure = 1; e.target.textContent = 'Confirm break'; }
            },
          }, 'Start break'))]),
    !LOCAL && h('div', { class: 'block' }, h('button', {
      class: 'btn',
      onclick: async () => {
        try { await api('logout', {}); } catch (e) { toast(e.message); return; }
        S.user = null; S.results.clear();
        dialog.close(); renderAccount(); reconnect();
      },
    }, 'Sign out')));
  api('history').then(({ rows }) => history.replaceChildren(rows.length
    ? h('table', {}, h('tr', {}, ['Against', 'Stake', 'P&L', 'Result'].map((t) => h('th', {}, t))), rows.map((r) => {
      const net = r.payout - r.stake;
      return h('tr', {}, h('td', {}, r.kind === 'cup' ? `Cup, ${r.size} players, place ${r.place}` : r.versus), h('td', { class: 'num' }, money(r.stake)), h('td', { class: `num ${tone(r.pnl)}` }, pnlText(r.pnl)), h('td', { class: `num ${tone(net)}` }, r.refunded ? 'Refunded' : pnlText(net)));
    }))
    : h('p', { class: 'empty' }, 'No staked matches yet. Practice runs are not recorded.')), (e) => history.replaceChildren(h('p', { class: 'err' }, e.message)));
}

export function renderAccount() {
  $('#account').replaceChildren(...(S.user
    ? [h('button', { class: 'wallet', onclick: profile, 'aria-label': `Account, balance ${money(S.user.balance)}` }, h('span', { class: 'name' }, S.user.name), h('span', { class: 'num' }, money(S.user.balance)))]
    : [h('button', { class: 'btn', onclick: () => signIn('login') }, LOCAL ? 'Pick a name' : 'Sign in')]));
}

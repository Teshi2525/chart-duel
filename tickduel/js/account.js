import { $, h, money, pnlText, tone, toast, clock, lengthText } from './dom.js';
import { S, fmtPrice } from './state.js';
import { drawRace } from './chart.js';
import { api, reconnect, LOCAL } from './net.js';

export const ONLINE = 'https://tickduel.williluca04.workers.dev/'; // where accounts are kept on a server
const dialog = $('#dialog');
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

export function openWindow(title, ...body) {
  dialog.replaceChildren(h('div', { class: 'dlg-head' }, h('h2', {}, title), h('button', { class: 'btn', onclick: () => dialog.close() }, 'Close')), ...body.flat().filter(Boolean));
  if (!dialog.open) dialog.showModal();
  return dialog;
}

/** mode: 'register', 'login', or 'recover' for a forgotten password. */
/** then: what to do once signed in. */
export function signIn(mode = 'register', then = null) {
  if (LOCAL) mode = 'register';
  const fresh = mode === 'register', lost = mode === 'recover';
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const f = new FormData(form), btn = $('button.volt', form);
      btn.disabled = true;
      try {
        const { user, code } = await api(mode, { name: f.get('name'), password: f.get('password'), code: f.get('code') });
        S.user = user;
        dialog.close();
        renderAccount();
        reconnect();
        if (code) showCode(code, fresh ? `You're in. ${money(user.balance)} in play money is yours.` : 'Your new password works. The old code is used up, so here is a new one.', then);
        else { then?.(); toast(fresh ? `You're in. ${money(user.balance)} in play money is yours.` : `Welcome back, ${user.name}`); }
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    },
  },
  h('label', {}, 'Player name', h('input', { name: 'name', required: true, minlength: 3, maxlength: 16, pattern: '[A-Za-z0-9_]+', title: 'Letters, numbers and underscores', autocomplete: 'username' })),
  lost && h('label', {}, 'Recovery code', h('input', { name: 'code', required: true, autocomplete: 'off', spellcheck: 'false', placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX' })),
  !LOCAL && h('label', {}, lost ? 'New password' : 'Password', h('input', { name: 'password', type: 'password', required: true, minlength: mode === 'login' ? 1 : 8, autocomplete: mode === 'login' ? 'current-password' : 'new-password' })),
  err,
  h('button', { class: 'btn volt' }, LOCAL ? 'Start playing' : fresh ? 'Create account' : lost ? 'Save new password' : 'Sign in'),
  !LOCAL && h('div', { class: 'links' },
    h('button', { type: 'button', class: 'link', onclick: () => signIn(fresh || lost ? 'login' : 'register', then) }, fresh || lost ? 'I know my password' : 'Create a new account'),
    mode === 'login' && h('button', { type: 'button', class: 'link', onclick: () => signIn('recover', then) }, 'Forgot password')));
  openWindow(LOCAL ? 'Pick your name' : fresh ? 'Create your account' : lost ? 'New password' : 'Sign in',
    LOCAL && h('p', { class: 'mute', style: 'margin-bottom:14px' }, 'You start with $100,000 in play money, saved in this browser only. ', onlineLink('Make a real account'), ' to keep everything and play on any device.'),
    fresh && !LOCAL && h('p', { class: 'mute', style: 'margin-bottom:14px' }, 'You start with $100,000 in play money. Your matches, trades, money and chart are saved to your account.'), form);
  $('input', form).focus();
}
export const onlineLink = (text) => h('a', { class: 'link', href: ONLINE, target: '_blank', rel: 'noopener' }, text);

/** Shown once. Only a hash of it is kept. */
function showCode(code, intro, then) {
  openWindow('Save this code', h('p', {}, intro), h('p', { class: 'code num' }, code),
    h('p', { class: 'mute' }, 'If you forget your password, this code is the only way back into your account. Write it down or save it with your passwords. It is not shown again.'),
    h('div', { class: 'links' },
      h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(code).then(() => toast('Code copied'), () => toast('Copying is blocked here. Write it down instead.')) }, 'Copy code'),
      h('button', { class: 'btn volt', onclick: () => { dialog.close(); then?.(); } }, 'I saved it')));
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

const WHY = { welcome: 'Welcome money', start: 'Balance when this list began', stake: 'Stake or cup entry', returned: 'Stake returned', restart: 'Stake returned, the site restarted', win: 'Winnings', topup: 'Top up', prize: 'Weekly race prize' };
let view = 'matches';

export function profile() {
  const u = S.user;
  const views = { matches: ['Matches', matchList], ...(!LOCAL && { money: ['Money', moneyList] }), settings: ['Limits', limitsView], ...(!LOCAL && { login: ['Login', loginView] }) };
  openWindow(u.name,
    h('div', { class: 'stats' },
      h('div', {}, h('b', { class: 'num' }, `${u.stats.won} / ${u.stats.played}`), h('span', { class: 'mute' }, 'Matches won')),
      h('div', {}, h('b', { class: `num ${tone(u.stats.net)}` }, pnlText(u.stats.net)), h('span', { class: 'mute' }, 'Net winnings')),
      h('div', {}, h('b', { class: 'num' }, money(u.balance)), h('span', { class: 'mute' }, 'Balance'))),
    u.canTopUp && h('button', { class: 'btn volt', style: 'margin-top:16px', onclick: () => act('topup', {}, 'Topped up to $10,000') }, 'Top up to $10,000'),
    !LOCAL && !u.hasRecovery && h('p', { class: 'note' }, 'You have no recovery code yet. Without one, a forgotten password means a lost account. ', h('button', { class: 'link', onclick: () => { view = 'login'; profile(); } }, 'Get a code')),
    LOCAL && h('p', { class: 'note' }, 'This player is saved in this browser only. ', onlineLink('Make a real account'), ' to keep everything and play on any device.'),
    h('div', { class: 'seg tabs', role: 'group', 'aria-label': 'Account' }, Object.entries(views).map(([k, [label]]) => h('button', { 'aria-pressed': String(k === view), onclick: () => { view = k; profile(); } }, label))),
    views[view][1](u));
}

/** A table that loads a page at a time. */
function pages(path, heads, row, empty) {
  const body = h('tbody', {}), table = h('table', {}, h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), body);
  const more = h('button', { class: 'btn', onclick: () => load() }, 'Show older'), box = h('div', { class: 'scroll' }, h('p', { class: 'empty' }, 'Loading…'));
  async function load() {
    more.disabled = true;
    try {
      const r = await api(path, { skip: body.children.length });
      body.append(...r.rows.map(row));
      box.replaceChildren(...(body.children.length ? [table, ...(r.more ? [more] : [])] : [h('p', { class: 'empty' }, empty)]));
    } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); }
    more.disabled = false;
  }
  load();
  return box;
}
const matchList = () => pages('history', ['When', 'Against', 'Stake', 'P&L', 'Result'], (r) => {
  const net = r.payout - r.stake, name = r.kind === 'cup' ? `Cup, ${r.size} players, place ${r.place}` : r.versus;
  return h('tr', {}, h('td', { class: 'mute' }, date(r.ended)), h('td', {}, r.saved ? h('button', { class: 'link', onclick: () => gameView(r, name) }, name) : name), h('td', { class: 'num' }, r.stake ? money(r.stake) : 'Practice'),
    h('td', { class: `num ${tone(r.pnl)}` }, pnlText(r.pnl)), h('td', { class: `num ${tone(net)}` }, r.refunded ? 'Refunded' : r.stake ? pnlText(net) : '–'));
}, LOCAL ? 'No staked matches yet.' : 'No matches yet.');
const moneyList = () => pages('money', ['When', 'What', 'Amount', 'Balance'], (r) => h('tr', {}, h('td', { class: 'mute' }, date(r.at)), h('td', {}, WHY[r.kind]), h('td', { class: `num ${tone(r.amount)}` }, pnlText(r.amount)), h('td', { class: 'num' }, money(r.balance))), 'Nothing yet.');

/** Every trade of one match. In a cup that is one list per round. */
async function gameView(r, name) {
  let games;
  try { ({ games } = await api('game', { id: r.id })); } catch (e) { toast(e.message); return; }
  openWindow(name, h('button', { class: 'link', onclick: profile }, 'Back to my account'), h('p', { class: 'mute' }, `${date(r.ended)}, ${lengthText(r.minutes)}`),
    games.map((g) => {
      const canvas = h('canvas', { class: 'pnl', 'aria-label': `Your profit and loss, ended at ${pnlText(g.pnl)}` });
      requestAnimationFrame(() => drawRace(canvas, [{ curve: g.curve }], ['#dcff3c']));
      return h('div', { class: 'block' }, h('h3', {}, g.label ? `${g.label}, ${g.against.join(', ')}` : 'Your trades', ' ', h('span', { class: `num ${tone(g.pnl)}` }, pnlText(g.pnl))), canvas,
        g.trades.length
          ? h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['Time', 'Trade', 'Price', ''].map((t) => h('th', {}, t))), g.trades.map(([ms, sym, side, qty, fill, auto]) => h('tr', {},
            h('td', { class: 'num' }, clock(Math.floor(ms / 1000) * 1000)), h('td', { class: side > 0 ? 'up' : 'down' }, `${side > 0 ? 'Bought' : 'Sold'} ${qty} ${sym}`), h('td', { class: 'num' }, fmtPrice(sym, fill)), h('td', { class: 'mute' }, auto ? 'Closed for you' : '')))))
          : h('p', { class: 'empty' }, 'You made no trades.'));
    }));
}

function limitsView(u) {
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
  return h('div', {},
    h('p', { class: 'mute', style: 'margin-bottom:12px' }, 'Tighter limits apply now. Looser ones take 24 hours.'), limits,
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
    h('div', { class: 'block' }, h('h3', {}, 'Your chart'), h('p', { class: 'mute', style: 'margin-bottom:12px' }, 'Colours, templates, indicators and drawing tools for every match.'), h('a', { class: 'btn', href: '#/chart', onclick: () => dialog.close() }, 'Chart settings')));
}

function loginView(u) {
  const ask = (path, button, fields, done) => {
    const err = h('p', { class: 'err', role: 'alert' });
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const btn = $('button', form);
        btn.disabled = true;
        try { const r = await api(path, Object.fromEntries(new FormData(form))); S.user = r.user; renderAccount(); done(r); } catch (x) { err.textContent = x.message; btn.disabled = false; }
      },
    }, h('input', { type: 'text', autocomplete: 'username', value: u.name, hidden: true }), fields, err, h('button', { class: 'btn' }, button));
    return form;
  };
  const old = () => h('label', {}, 'Current password', h('input', { name: 'old', type: 'password', required: true, autocomplete: 'current-password' }));
  return h('div', {},
    h('p', { class: 'mute' }, `Account made ${date(u.since)}.`),
    h('div', { class: 'block' }, h('h3', {}, 'Recovery code'), h('p', { class: 'mute', style: 'margin-bottom:12px' }, u.hasRecovery ? 'Lets you back in if you forget your password. A new code replaces the one you have.' : 'Lets you back in if you forget your password. You do not have one yet.'),
      ask('recovery', 'Get a new code', [old()], (r) => showCode(r.code, 'This is your new recovery code.'))),
    h('div', { class: 'block' }, h('h3', {}, 'Change password'), h('p', { class: 'mute', style: 'margin-bottom:12px' }, 'This signs you out on your other devices.'),
      ask('password', 'Change password', [old(), h('label', {}, 'New password', h('input', { name: 'password', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' }))], () => { dialog.close(); reconnect(); toast('Password changed'); })),
    h('div', { class: 'block' }, h('button', {
      class: 'btn',
      onclick: async () => {
        try { await api('logout', {}); } catch (e) { toast(e.message); return; }
        S.user = null; S.results.clear();
        dialog.close(); renderAccount(); reconnect();
      },
    }, 'Sign out')));
}

export function renderAccount() {
  $('#account').replaceChildren(...(S.user
    ? [h('button', { class: 'wallet', onclick: () => { view = 'matches'; profile(); }, 'aria-label': `Account, balance ${money(S.user.balance)}` }, h('span', { class: 'name' }, S.user.name), h('span', { class: 'num' }, money(S.user.balance)))]
    : [h('button', { class: 'btn', onclick: () => signIn('login') }, LOCAL ? 'Pick a name' : 'Sign in')]));
}

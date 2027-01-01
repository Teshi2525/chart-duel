/** The screens for playing someone you know by link. Only the version without a server has them (`friends` is null on the server). */
import { h, money, lengthText, toast } from './dom.js';
import { S } from './state.js';
import { friends, api } from './net.js';
import { openWindow, signIn, renderAccount } from './account.js';
import { sizeName, prizeOf } from './lobby.js';

let busy = false;
export async function inviteFriend() {
  if (!S.user) return signIn();
  const { size, minutes, stake } = S.slip;
  if (!(Number.isInteger(stake) && stake >= 10 && stake <= 50000)) return toast('Stakes run from $10 to $50,000 in whole dollars');
  if (busy) return;
  busy = true;
  toast('Making your invite…');
  try { await friends.invite({ size, minutes, stake: stake * 100 }); } catch (e) { toast(e.message); }
  busy = false;
}

/** The link to send, shown while you wait. */
export function inviteBox(roomId, link) {
  const field = h('input', { type: 'text', readonly: true, value: link, 'aria-label': 'Invite link', onclick: () => field.select() });
  const copy = h('button', { class: 'btn volt', onclick: () => navigator.clipboard.writeText(link).then(() => toast('Link copied. Send it to your friend.'), () => { field.select(); toast('Copy the link from the box.'); }) }, 'Copy link');
  return h('div', { class: 'invite' }, h('p', {}, 'Send this link to your friend:'), h('div', {}, field, copy),
    navigator.share && h('button', { class: 'btn', onclick: () => navigator.share({ title: 'Trade against me on TickDuel', url: link }).catch(() => {}) }, 'Share'),
    friends.canFill(roomId) && h('button', { class: 'btn', onclick: () => friends.fill(roomId) }, 'Start now, bots take the empty seats'),
    h('p', { class: 'mute' }, 'The match runs on your page, so keep it open until the end.'));
}

let opened = '';
export async function openInvite(code) {
  if (!friends) { location.hash = '#/'; return; }
  if (opened === code) return;
  opened = code;
  const box = h('div', {}, h('p', { class: 'mute' }, 'Connecting to your friend…'));
  let found = null, closed = false;
  const dialog = openWindow('Play a friend', box);
  dialog.addEventListener('close', () => { closed = true; opened = ''; found?.close(); if (location.hash.startsWith('#/join/')) location.hash = '#/'; }, { once: true });
  try { found = await friends.look(code); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
  if (closed) return found.close();
  if (found.full) return box.replaceChildren(h('p', {}, `${found.from}'s match is already full or running.`));
  const err = h('p', { class: 'err', role: 'alert' });
  const name = !S.user && h('input', { name: 'name', required: true, minlength: 3, maxlength: 16, pattern: '[A-Za-z0-9_]+', title: 'Letters, numbers and underscores', autocomplete: 'username' });
  box.replaceChildren(h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        if (!S.user) { S.user = (await api('register', { name: name.value })).user; renderAccount(); }
        found.accept();
        dialog.close();
      } catch (x) { err.textContent = x.message; }
    },
  },
  h('p', {}, h('b', {}, found.from), ` invites you to a ${sizeName(found.size)} match, ${lengthText(found.minutes)}. Winner gets ${money(prizeOf(found.stake, found.size))} in play money.`),
  name && h('label', { style: 'margin-top:14px' }, 'Your name', name), err,
  h('button', { class: 'btn volt' }, `Join for ${money(found.stake)}`),
  h('p', { class: 'mute' }, "You connect straight to your friend's browser, so it can see your internet address. Only join people you know.")));
}

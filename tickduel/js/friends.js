/** The screens for playing someone you know by link. `friends` connects two browsers directly, in the version without a server. It is null when there is one. */
import { $, h, money, lengthText, toast } from './dom.js';
import { S } from './state.js';
import { friends, api, say } from './net.js';
import { openWindow, signIn, renderAccount, onlineLink, ONLINE } from './account.js';
import { sizeName, prizeOf } from './lobby.js';

let busy = false;
/** The link for a seat that waits for a friend. */
export const inviteLink = (room) => (friends ? friends.link(room.id) : room.private ? `${location.origin}${location.pathname}#/join/${room.id}` : null);

/** Direct connections fail on many networks, so the version with a server comes first. */
export function inviteFriend() {
  if (!friends) return makeInvite();
  openWindow('Play a friend',
    h('p', {}, 'Friend matches work best on the full site. It works on every network, and your account and matches are saved.'),
    h('p', { style: 'margin:16px 0' }, h('a', { class: 'btn volt', href: ONLINE, target: '_blank', rel: 'noopener' }, 'Open the full site')),
    h('p', { class: 'mute' }, 'Or connect your two browsers directly from here. Some networks block that.'),
    h('button', { class: 'btn', style: 'margin-top:10px', onclick: () => { $('#dialog').close(); makeInvite(); } }, 'Try it here anyway'));
}
async function makeInvite() {
  if (!S.user) return signIn();
  const { size, minutes, stake } = S.slip;
  if (!(Number.isInteger(stake) && stake >= 10 && stake <= 50000)) return toast('Stakes run from $10 to $50,000 in whole dollars');
  if (!friends) { if (!say({ t: 'join', cfg: { size, minutes, stake: stake * 100, start: 'now', invite: true } })) toast('Reconnecting. Try again in a moment.'); return; }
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
    friends?.canFill(roomId) && h('button', { class: 'btn', onclick: () => friends.fill(roomId) }, 'Start now, bots take the empty seats'),
    h('p', { class: 'mute' }, friends ? 'The match runs on your page, so keep it open until the end.' : 'The match starts when your friend joins. The link works for 15 minutes after you leave this site.'));
}

let opened = '';
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/join/')) opened = ''; });
export async function openInvite(code) {
  if (opened === code) return; // the page asks again each time it reconnects, also right after signing up
  opened = code;
  if (!friends) return openServerInvite(code);
  const box = h('div', {}, h('p', { class: 'mute' }, 'Connecting to your friend…'));
  let found = null, closed = false;
  const dialog = openWindow('Play a friend', box);
  dialog.addEventListener('close', () => { closed = true; opened = ''; found?.close(); if (location.hash.startsWith('#/join/')) location.hash = '#/'; }, { once: true });
  try { found = await friends.look(code); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message), h('p', { style: 'margin-top:12px' }, 'This always works on the full site: ', onlineLink('open it'), ', and ask your friend to send an invite from there.')); return; }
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

async function openServerInvite(id) {
  const leave = () => { if (location.hash.startsWith('#/join/')) location.hash = '#/'; };
  let m;
  try { m = await api('invite', { id }); } catch (e) { leave(); openWindow('Play a friend', h('p', { class: 'err' }, e.message)); return; }
  if (S.user && m.from === S.user.name) { leave(); return toast('This is your own invite. Send the link to your friend.'); }
  const again = () => openServerInvite(id);
  const dialog = openWindow('Play a friend',
    h('p', {}, h('b', {}, m.from), ` invites you to a ${sizeName(m.size)} match, ${lengthText(m.minutes)}. Winner gets ${money(prizeOf(m.stake, m.size))} in play money.`),
    h('div', { class: 'links' }, S.user
      ? h('button', { class: 'btn volt', onclick: () => { if (say({ t: 'join', cfg: { roomId: id } })) { dialog.close(); leave(); } else toast('Reconnecting. Try again in a moment.'); } }, `Join for ${money(m.stake)}`)
      : [h('button', { class: 'btn volt', onclick: () => signIn('register', again) }, 'Create an account to join'), h('button', { class: 'btn', onclick: () => signIn('login', again) }, 'I have an account')]));
}

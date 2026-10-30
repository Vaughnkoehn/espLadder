// Touch support for tablets. Everything here reacts to pointerType 'touch' only, so a mouse is untouched.
//
// Two gaps a finger has on a desktop style page:
//  1. Safari on iOS sends no contextmenu event on a long press, and the right-click menus carry a lot.
//  2. touch-action is ignored on shapes inside an SVG, so a finger that starts on an instruction or the
//     rung number strip scrolls the page and the drag is cancelled.
// So: press and hold still for HOLD_MS to pick a thing up. Move and it drags (scrolling is blocked from
// then on); lift without moving and its menu opens. A quick swipe still scrolls and a tap still selects.

const HANDLES = '[data-act="rungsel"], [data-act="el"], .brcorner, .brgrab';   // what a rung lets you drag
const MENU_AREAS = '#rungs, #tab-tags, #progbar, #taskName';                  // where a right-click menu exists
const HOLD_MS = 350;       // held still this long = picked up
const MENU_MS = 500;       // held this long on something that cannot be dragged = menu
const SLOP = 8;            // px of wobble a finger is allowed

let st = null;             // the press in progress: { target, x, y, handle, lifted, moved, timer }
let lastTouchAt = 0;

// true while a finger has picked something up (held still long enough), false for a plain swipe or tap
export function touchLifted() { return !!(st && st.lifted); }

function clear() {
  if (!st) return;
  clearTimeout(st.timer);
  if (st.handle) st.handle.classList.remove('lift');
  st = null;
}

function fireMenu(target, x, y) {
  const t = target.isConnected ? target : document.elementFromPoint(x, y);
  if (!t) return;
  // the finger comes up over the spot the menu opens at, and that click would press a menu item
  const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', swallow, true), 700);
  t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }));
}

export function initTouch() {
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    lastTouchAt = Date.now();
    clear();
    if (!e.isPrimary || !e.target.closest) return;
    if (!e.target.closest(MENU_AREAS)) return;
    const handle = e.target.closest('#rungs') ? e.target.closest(HANDLES) : null;
    const s = st = { target: e.target, x: e.clientX, y: e.clientY, handle, lifted: false, moved: false, timer: 0 };
    if (handle) {
      s.timer = setTimeout(() => { s.lifted = true; handle.classList.add('lift'); if (navigator.vibrate) navigator.vibrate(12); }, HOLD_MS);
    } else {
      s.timer = setTimeout(() => { const { target, x, y } = s; st = null; fireMenu(target, x, y); }, MENU_MS);
    }
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (!st || e.pointerType !== 'touch') return;
    if (Math.hypot(e.clientX - st.x, e.clientY - st.y) <= SLOP) return;
    st.moved = true;
    if (!st.lifted) clear();                  // moved before it was picked up: a swipe, let the page scroll
  }, true);

  document.addEventListener('pointerup', (e) => {
    if (!st || e.pointerType !== 'touch') return;
    const s = st;
    clear();
    if (s.lifted && !s.moved) fireMenu(s.target, s.x, s.y);   // held and let go in place: its menu
  }, true);
  document.addEventListener('pointercancel', clear, true);

  // once something is picked up the drag owns the finger, so the page must not scroll under it
  document.addEventListener('touchmove', (e) => { if (st && st.lifted && e.cancelable) e.preventDefault(); }, { passive: false });

  // some browsers do send their own contextmenu after a long press; ours has already run
  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted && Date.now() - lastTouchAt < 1500) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

// Phone: the organizer is a drawer over the page (a button in the toolbar opens it) so the rungs get the screen.
export function initDrawer() {
  const btn = document.getElementById('btnDrawer'), scrim = document.getElementById('scrim'), side = document.getElementById('side');
  if (!btn || !scrim || !side) return;
  const set = (on) => { document.body.classList.toggle('drawer', on); btn.setAttribute('aria-expanded', String(on)); };
  btn.addEventListener('click', () => set(!document.body.classList.contains('drawer')));
  scrim.addEventListener('click', () => set(false));
  // going somewhere closes it; opening or closing a group (summary) does not
  side.addEventListener('click', (e) => { if (!e.target.closest('summary') && e.target.closest('button, .progchip, .treeitem')) setTimeout(() => set(false), 0); });
  const q = window.matchMedia('(pointer: coarse) and (max-width: 760px)');
  q.addEventListener('change', (m) => { if (!m.matches) set(false); });
}

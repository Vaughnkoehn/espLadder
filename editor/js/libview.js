// Library page (work area tab): the library's settings and its functions, written out the way they work in a rung.
// Everything comes from the manifest, so it reads the same for every library. (The source code viewer was removed on request:
// ask your AI what a library does, and have it write the manifest with the espladder-library-manifest skill.)
import { manName } from './libs.js';

export function createLibView({ $, esc, getProject, getManifest, onSetting, onRename }) {
  let ix = -1;
  const instance = () => (getProject().libs || [])[ix] || null;

  const argRow = (a) => {
    const unit = a.unit ? ` <span class="muted">${esc(a.unit)}</span>` : '';
    const pick = a.choices ? `<div class="muted small">${a.choices.map((c) => `<code>${esc(c.v)}</code> ${esc(c.t)}`).join(' &middot; ')}</div>` : '';
    const def = a.default !== undefined && a.default !== '' ? ` <span class="muted small">(starts as ${esc(a.default)})</span>` : '';
    return `<tr><td><b>${esc(a.label || a.name)}</b>${unit}${def}${a.help ? `<div class="muted small">${esc(a.help)}</div>` : ''}${pick}</td><td class="muted small">${esc(a.type)}</td></tr>`;
  };
  const fnCard = (f) => `<div class="lvfncard"><div><b>${esc(f.name)}</b> <span class="muted">${esc(f.label || '')}</span></div>
      ${(f.args || []).length ? `<table class="lvargs">${f.args.map(argRow).join('')}</table>` : '<div class="muted small">No arguments.</div>'}
      ${f.ret ? `<div class="small">Puts the result (${esc(f.ret)}) in a tag you choose.</div>` : ''}</div>`;

  function page(inst, man) {
    const settings = (man.settings || []).map((s) => `<tr><td><label for="lvs_${esc(s.name)}">${esc(s.label || s.name)}</label></td><td><input id="lvs_${esc(s.name)}" data-lvset="${esc(s.name)}" type="number" value="${esc(inst.settings?.[s.name] ?? s.default ?? 0)}"></td></tr>`).join('');
    return `<div class="lvpage">
      <h3><input class="lvname" data-lvname value="${esc(inst.name)}" title="Click to rename this library. Instructions that use it follow." spellcheck="false" autocomplete="off"></h3>
      <div class="muted small">${esc(manName(man) || man.id)}${man.type ? ' &middot; class <code>' + esc(man.type) + '</code>' : ''}</div>
      ${(man.deps || []).length ? `<div class="small">Package: ${man.deps.map((d) => `<code>${esc(d)}</code>`).join(', ')}</div>` : ''}
      ${settings ? `<h4>Settings</h4><table class="lvset">${settings}</table>` : ''}
      <h4>Instructions</h4>
      <div class="lvfns">${(man.functions || []).map(fnCard).join('') || '<span class="muted small">none</span>'}</div></div>`;
  }

  function render(i) {
    const host = $('#tab-libview'); if (!host) return;
    ix = i;
    const inst = instance(), man = inst ? getManifest(getProject(), inst.id) : null;
    // keep the cursor in a setting field while it is being typed in (the page is asked to redraw after every change)
    const focus = document.activeElement?.dataset?.lvset;
    host.innerHTML = inst && man ? page(inst, man) : '<div class="card"><p class="muted">Pick a library in the side menu.</p></div>';
    if (focus) host.querySelector(`[data-lvset="${focus}"]`)?.focus();
  }

  const host = $('#tab-libview');
  if (host) host.addEventListener('change', (e) => {
    if (e.target.dataset.lvname !== undefined && onRename) { if (!onRename(ix, e.target.value)) e.target.value = instance()?.name || ''; return; }
    if (e.target.dataset.lvset !== undefined && onSetting) onSetting(ix, e.target.dataset.lvset, +e.target.value);
  });
  return { render };
}

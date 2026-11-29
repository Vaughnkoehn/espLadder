// The editor's side of the shared registry: two read-only calls to the local helper (helper/serve.js, helper/registry.mjs).
// The helper does the network, the signature and the hash checks. Nothing here decides what is trustworthy.
const get = async (url) => {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (r.status === 404 && !j.error) throw new Error('the running helper is older than this editor (404)');
  if (!r.ok) throw new Error(j.error || `registry answered ${r.status}`);
  return j;
};

// { entries: [{ kind, id, name, version, description, author, tags, tier }], revoked: [{ kind, id, version, reason }] }
export const registryList = () => get('/api/registry/list');

// { entry, tier, review: [text], data }: data is a board definition or a library manifest, already checked.
export const registryEntry = (kind, id) => get(`/api/registry/entry?${new URLSearchParams({ kind, id })}`);

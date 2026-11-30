// Publishes the shared registry: builds it, signs it with the private key on THIS computer, checks the result the way the
// app will, and pushes it to the gh-pages branch (GitHub Pages serves that branch at REGISTRY_BASE in helper/registry.mjs).
//
//   node tools/publish-registry.mjs [--dry-run] [--yes] [--key ~/espladder-registry-key.pem]
//
// WHY IT RUNS HERE AND NOT IN CI: the signing key never leaves this computer. GitHub only ever stores the signed output.
//
// WHAT IT REFUSES:
//   - to publish anything that is not on main (the registry folder and the tools must match origin/main exactly, so what
//     gets signed is what was reviewed and merged, not whatever is in the working folder)
//   - an entry that changed without a new version, or a version that went backwards (checked against what is live now)
//   - a key that does not match REGISTRY_PUBKEY in helper/registry.mjs (the app would reject everything)
//   - to force push: it only ever adds a commit to gh-pages
//
// --dry-run   builds, signs and checks everything, shows what would change, pushes nothing
// --yes       skip the "push this?" question
// Options for tests and for anyone running a separate copy: --remote <git url>, --branch <name>, --skip-git-checks
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadRegistry, checkAgainst, writeBuild } from './registry.mjs';
import { loadIndex, REGISTRY_BASE } from '../helper/registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const die = (m) => { console.error(`\nNot published: ${m}`); process.exit(1); };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (cwd, ...a) => { try { return git(cwd, ...a); } catch { return null; } };

const branch = opt('branch', 'gh-pages');
const keyFile = path.resolve(String(opt('key', '~/espladder-registry-key.pem')).replace(/^~(?=\/)/, os.homedir()));
const dry = flag('dry-run');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'espladder-publish-'));
const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true });
process.on('exit', cleanup);

try {
  // 1. what is being published must be what is on main
  if (!flag('skip-git-checks')) {
    git(ROOT, 'fetch', '--quiet', 'origin', 'main');
    const head = git(ROOT, 'rev-parse', 'HEAD'), main = git(ROOT, 'rev-parse', 'origin/main');
    if (head !== main) die('this folder is not at the latest origin/main. Run: git switch main && git pull');
    const dirty = git(ROOT, 'status', '--porcelain', '--', 'registry', 'tools', 'helper', 'editor');
    if (dirty) die(`uncommitted changes in files that decide what is published:\n${dirty}`);
  }

  // 2. the key
  if (!fs.existsSync(keyFile)) die(`no signing key at ${keyFile}. It stays on your computer and is never in the project.`);
  const pem = fs.readFileSync(keyFile, 'utf8');

  // 3. check the entries
  const r = loadRegistry(path.join(ROOT, 'registry'));
  const remote = opt('remote', git(ROOT, 'remote', 'get-url', 'origin'));

  // 4. the live branch (or a new empty one), so the new index can be checked against what people have now
  const work = path.join(tmp, 'pages');
  fs.mkdirSync(work);
  const exists = tryGit(tmp, 'ls-remote', '--exit-code', '--heads', remote, branch) !== null;
  let prevIdx = null;
  if (exists) {
    git(tmp, 'clone', '--quiet', '--branch', branch, '--single-branch', remote, work);
    const pf = path.join(work, 'index.json');
    if (fs.existsSync(pf)) prevIdx = JSON.parse(fs.readFileSync(pf, 'utf8'));
  } else {
    git(work, 'init', '--quiet', '-b', branch);
    git(work, 'remote', 'add', 'origin', remote);
  }
  if (prevIdx) r.problems.push(...checkAgainst(r.entries, prevIdx));
  if (r.problems.length) die(`${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}:\n${r.problems.map((p) => `  - ${p}`).join('\n')}`);
  for (const e of r.entries.filter((x) => x.review.length)) console.log(`REVIEW ${e.kind} ${e.id}:\n${e.review.map((x) => `    ${x}`).join('\n')}`);

  // 5. build and sign into a separate folder, then check it the way the app will (real key, real checks)
  const out = path.join(tmp, 'out');
  const idx = writeBuild(out, r.entries, r.revoked, pem);
  if (prevIdx && idx.seq <= prevIdx.seq) die(`the new index number (${idx.seq}) is not higher than the live one (${prevIdx.seq}). Check this computer's clock.`);
  try { await loadIndex({ base: out, state: { get: () => 0, set: () => {} } }); }
  catch (e) { die(`the signed result does not pass the app's own check: ${e.message}\nIs the key the one whose public half is in helper/registry.mjs?`); }

  // 6. swap the new files into the branch and show what changed
  for (const n of fs.readdirSync(work)) if (n !== '.git') fs.rmSync(path.join(work, n), { recursive: true, force: true });
  fs.cpSync(out, work, { recursive: true });
  fs.writeFileSync(path.join(work, '.nojekyll'), '');
  git(work, 'add', '-A');
  const changes = git(work, 'status', '--short');
  if (!changes) { console.log('\nNothing to publish: what is live already matches.'); process.exit(0); }
  const before = new Map((prevIdx ? prevIdx.entries : []).map((e) => [`${e.kind}:${e.id}`, e.version]));
  console.log(`\nIndex number ${idx.seq}. Entries:`);
  for (const e of idx.entries) { const was = before.get(`${e.kind}:${e.id}`); console.log(`  ${was === undefined ? 'NEW    ' : was === e.version ? 'same   ' : 'UPDATED'} ${e.kind} ${e.id} ${was && was !== e.version ? `${was} -> ` : ''}${e.version}  [${e.tier}]`); }
  for (const [k] of before) if (!idx.entries.some((e) => `${e.kind}:${e.id}` === k)) console.log(`  REMOVED ${k.replace(':', ' ')}`);
  if (idx.revoked.length) console.log(`  ${idx.revoked.length} revoked`);
  if (dry) { console.log(`\nDry run: signed and checked, nothing pushed. It would publish to ${REGISTRY_BASE}`); process.exit(0); }

  // 7. confirm, commit, push (a normal push: never forced)
  if (!flag('yes')) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const a = (await rl.question(`\nPush this to the ${branch} branch? Everyone's app will see it. (y/N) `)).trim().toLowerCase();
    rl.close();
    if (a !== 'y' && a !== 'yes') die('cancelled.');
  }
  const name = tryGit(ROOT, 'config', 'user.name') || 'registry', email = tryGit(ROOT, 'config', 'user.email') || 'registry@users.noreply.github.com';
  git(work, '-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '--quiet', '-m', `Publish registry, index ${idx.seq}`);
  git(work, 'push', '--quiet', 'origin', `HEAD:${branch}`);
  console.log(`\nPublished. It can take a minute or two to appear at ${REGISTRY_BASE}`);
} catch (e) {
  die(String((e.stderr && e.stderr.toString().trim()) || e.message || e));
}

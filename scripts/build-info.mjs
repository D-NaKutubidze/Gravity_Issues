/** Which version is this? "1.3.0 b96ce1b", with a + if files were changed since that commit. Shown in the menu, F3, the server's health check and its log. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function revision() {
  const archived = read('scripts/revision.txt').trim();
  if (/^[0-9a-f]{7,40}$/.test(archived)) return archived.slice(0, 7); // unpacked from a source archive
  const ci = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (ci) return ci.slice(0, 7);
  try { return git('rev-parse', '--short=7', 'HEAD').slice(0, 7) + (git('status', '--porcelain', '--untracked-files=no') ? '+' : ''); } catch { return 'local'; }
}
export const buildInfo = () => `${JSON.parse(read('package.json')).version} ${revision()}`;

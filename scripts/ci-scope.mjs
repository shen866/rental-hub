import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

/** Unknown infrastructure changes and manual runs get the full matrix. */
export function plan(event, files = []) {
  const pr = event === 'pull_request';
  const nightly = event === 'schedule';
  const main = event === 'push';
  const inputs = files.filter(
    (file) => !file.startsWith('docs/') && !file.endsWith('.md'),
  );
  const changed = (pattern) => inputs.some((file) => pattern.test(file));
  const full =
    (!pr && !main && !nightly) ||
    (pr &&
      (!files.length ||
        inputs.some((file) => !/^apps\/(api|client|guide)\//.test(file)) ||
        changed(
          /Dockerfile|\/package\.json$|^apps\/api\/(src\/(database|common|shared|config|modules\/(auth|identity|setup|operating-scope|apartment-groups))\/|scripts\/|test\/.*setup|.*jest)|^apps\/client\/(nginx\.conf$|src\/auth\/)/,
        )));
  const core = main || full;
  const client = changed(/^apps\/client\//);
  const web = core || client || changed(/^apps\/guide\//);
  const api = core || changed(/^apps\/api\//);
  const special =
    full ||
    nightly ||
    changed(
      /^apps\/api\/(test\/|src\/modules\/(accounting|bills|checkouts|deposit-accounts|expenses|leases|ledger|master-leases|reminders|apartments|workspace)\/)/,
    );
  const recognition =
    core ||
    changed(
      /^apps\/api\/(recognition\/|src\/modules\/imports\/|(?:src|test)\/(?:.*\/)?(?:[\w-]+-)?(?:import|recognition)[.-])/,
    );
  const postgres = [];
  if (api) postgres.push('integration', 'core');
  if (client || api) postgres.push('browser');
  if (special) postgres.push('special');
  const images = [];
  if (core) images.push('ubuntu-24.04');
  if (full || nightly) images.push('ubuntu-24.04-arm');
  return { web, postgres, images, restore: core, recognition };
}

/** Each Jest file belongs to one runner, including the browser-backed import suite. */
export function suiteFor(path) {
  if (path === 'test/workspace-scale.e2e-spec.ts') return 'workspace-scale';
  if (/\/(.*-browser\.e2e|import-model\.integration)-spec\.ts$/.test(path))
    return 'browser';
  if (
    /\/(load|scale|three-month-operation|annual-operation|mixed-operation)\.e2e-spec\.ts$/.test(
      path,
    )
  )
    return 'special';
  if (path.endsWith('.integration-spec.ts')) return 'integration';
  if (path.endsWith('.e2e-spec.ts')) return 'core';
}

/** Compare the actual merge result with its first parent, including removed paths. */
function printPlan() {
  const event = process.env.GITHUB_EVENT_NAME;
  const paths =
    event === 'pull_request'
      ? execFileSync(
          'git',
          ['diff', '--no-renames', '--name-only', '-z', 'HEAD^1', 'HEAD'],
          { encoding: 'utf8' },
        )
          .split('\0')
          .filter(Boolean)
      : [];
  for (const [key, value] of Object.entries(plan(event, paths))) {
    console.log(key + '=' + JSON.stringify(value));
  }
}

/** Keep the repository Jest configuration and its worker limit. */
function runSuite(suite) {
  const paths = readdirSync('apps/api/test', { recursive: true })
    .map((file) => 'test/' + file)
    .filter((path) => suiteFor(path) === suite);
  if (!paths.length) throw new Error('Empty CI suite: ' + suite);
  execFileSync(
    'pnpm',
    [
      '--filter',
      '@rental-hub/api',
      'exec',
      'jest',
      '--config',
      './test/jest-postgres.cjs',
      ...(suite === 'workspace-scale' ? ['--runInBand'] : []),
      '--runTestsByPath',
      ...paths,
    ],
    { stdio: 'inherit' },
  );
}

if (process.argv[1] === import.meta.filename) {
  if (process.argv[2]) runSuite(process.argv[2]);
  else printPlan();
}

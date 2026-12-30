import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewJobs } from './check-release-jobs.mjs';
import { plan, suiteFor } from './ci-scope.mjs';

const pr = (...files) => plan('pull_request', files);
const full = plan('workflow_dispatch');

test('main and nightly cover the complete matrix without repeating PostgreSQL suites', () => {
  const main = plan('push');
  const nightly = plan('schedule');
  for (const key of ['postgres', 'images']) {
    assert.deepEqual([...main[key], ...nightly[key]], full[key]);
  }
  assert.ok(main.web && main.restore && main.recognition);
  assert.deepEqual(main.images, ['ubuntu-24.04']);
  assert.deepEqual(nightly.postgres, ['special']);
});

test('select only relevant PR jobs', () => {
  assert.deepEqual(pr('README.md').postgres, []);
  assert.deepEqual(pr('apps/client/src/App.tsx').postgres, ['browser']);
  assert.ok(pr('apps/client/src/App.tsx').web);
  assert.ok(pr('apps/api/recognition/eval/example.ts').recognition);
  assert.deepEqual(pr('apps/api/src/modules/tenants/a.ts').postgres, [
    'integration',
    'core',
    'browser',
  ]);
  assert.deepEqual(
    pr('apps/api/src/modules/ledger/a.ts').postgres,
    full.postgres,
  );
});

test('high risk changes retain all checks even in mixed PRs', () => {
  for (const path of [
    'deploy/install.sh',
    'Dockerfile',
    '.github/workflows/ci.yml',
    'pnpm-lock.yaml',
    'apps/api/src/database/migrations/a.ts',
    'apps/api/src/modules/identity/a.ts',
    'apps/client/src/auth/OperatingView.tsx',
  ]) {
    assert.deepEqual(pr('README.md', path), full);
  }
});

test('browser and long running suites stay separate from core tests', () => {
  assert.equal(suiteFor('test/import-model.integration-spec.ts'), 'browser');
  assert.equal(suiteFor('test/apartment-browser.e2e-spec.ts'), 'browser');
  assert.equal(suiteFor('test/lease.integration-spec.ts'), 'integration');
  assert.equal(suiteFor('test/lease.e2e-spec.ts'), 'core');
  for (const name of [
    'load',
    'scale',
    'three-month-operation',
    'annual-operation',
    'mixed-operation',
  ])
    assert.equal(suiteFor('test/' + name + '.e2e-spec.ts'), 'special');
  assert.equal(suiteFor('test/env.setup.ts'), undefined);
});

test('候选提交按 CI 分组和关键步骤核对，跳过或失败需同版本补测', () => {
  const sha = 'a'.repeat(40);
  const jobs = [
    'plan',
    'static',
    'verify',
    'web',
    'postgres (integration)',
    'postgres (core)',
    'postgres (browser)',
    'postgres (special)',
    'test-images (ubuntu-24.04)',
    'test-images (ubuntu-24.04-arm)',
  ].map((name, i) => ({
    name,
    head_sha: sha,
    html_url: 'https://github.com/example/app/actions/runs/1/job/' + i,
    conclusion: 'success',
    steps: [
      'Run pnpm check',
      'Run bash scripts/test-apartment-restore.sh',
      'Run pnpm test:recognition',
    ].map((name) => ({ name, conclusion: 'success' })),
  }));
  const first = structuredClone(jobs);
  first.pop();
  first[7].conclusion = 'skipped';
  first[3].conclusion = 'failure';
  first[4].steps[2].conclusion = 'skipped';
  assert.deepEqual(reviewJobs(sha, [{ jobs: first }]).missing, [
    'web',
    'postgres (special)',
    'test-images (ubuntu-24.04-arm)',
    'pnpm test:recognition',
  ]);
  const result = reviewJobs(sha, [{ jobs: first }, { jobs }]);
  assert.deepEqual(result.missing, []);
  assert.equal(result.ignored.length, 3);
  for (const patch of [
    { head_sha: 'b'.repeat(40) },
    { html_url: '' },
    { html_url: 'https://github.com/other/app/actions/runs/1/job/1' },
  ]) {
    assert.throws(() =>
      reviewJobs(sha, [{ jobs }, { jobs: [{ ...jobs[0], ...patch }] }]),
    );
  }
});

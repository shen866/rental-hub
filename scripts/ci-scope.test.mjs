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
  const docs = pr('README.md');
  assert.deepEqual(docs.postgres, []);
  assert.deepEqual(
    pr(
      'docs/import.md',
      'apps/api/recognition/README.md',
      'apps/client/AGENTS.md',
    ),
    docs,
  );
  assert.equal(
    pr('apps/client/src/pages/imports/Migration.tsx').recognition,
    false,
  );
  assert.equal(
    pr('apps/api/src/modules/tenants/important.ts').recognition,
    false,
  );
  for (const path of [
    'apps/api/src/modules/imports/parsers/history-excel.parser.ts',
    'apps/api/src/modules/ai/services/import-model.service.ts',
    'apps/api/test/import-model.integration-spec.ts',
    'apps/api/src/modules/leases/services/lease-import-queries.ts',
  ]) {
    assert.equal(pr('docs/import.md', path).recognition, true);
  }
  assert.deepEqual(
    pr('apps/api/src/modules/workspace/a.ts').postgres,
    full.postgres,
  );
  assert.deepEqual(pr('apps/client/src/App.tsx').postgres, ['browser']);
  assert.ok(pr('apps/guide/src/main.tsx').web);
  assert.deepEqual(pr('apps/guide/src/main.tsx').postgres, []);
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
    'apps/client/nginx.conf',
    'apps/admin/src/main.tsx',
    '.github/workflows/ci.yml',
    'pnpm-lock.yaml',
    'apps/api/src/database/migrations/a.ts',
    'apps/api/src/modules/identity/a.ts',
    'apps/api/src/modules/operating-scope/a.ts',
    'apps/api/src/modules/apartment-groups/a.ts',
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
  assert.equal(suiteFor('test/workspace-scale.e2e-spec.ts'), 'workspace-scale');
  assert.equal(suiteFor('test/env.setup.ts'), undefined);
});

test('候选提交按 CI 分组和关键步骤核对，跳过或失败需同版本补测', () => {
  const sha = 'a'.repeat(40);
  const steps = {
    static: ['Run pnpm check'],
    'postgres (integration)': [
      'Run bash scripts/test-apartment-restore.sh',
      'Run pnpm test:recognition',
    ],
    'postgres (special)': ['Run pnpm test:workspace-scale'],
  };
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
    steps: (steps[name] ?? []).map((name) => ({ name, conclusion: 'success' })),
  }));
  const misleading = structuredClone(jobs);
  for (const job of misleading) {
    for (const step of job.steps)
      step.name = step.name.replace('Run ', 'Run echo ');
  }
  assert.deepEqual(reviewJobs(sha, [{ jobs: misleading }]).missing, [
    'pnpm check',
    'pnpm test:workspace-scale',
    'bash scripts/test-apartment-restore.sh',
    'pnpm test:recognition',
  ]);
  const first = structuredClone(jobs);
  first.pop();
  const job = (name) => first.find((item) => item.name === name);
  job('postgres (special)').conclusion = 'skipped';
  job('web').conclusion = 'failure';
  job('postgres (integration)').steps.find(
    (step) => step.name === 'Run pnpm test:recognition',
  ).conclusion = 'skipped';
  assert.deepEqual(reviewJobs(sha, [{ jobs: first }]).missing, [
    'web',
    'postgres (special)',
    'test-images (ubuntu-24.04-arm)',
    'pnpm test:workspace-scale',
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

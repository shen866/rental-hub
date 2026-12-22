import assert from 'node:assert/strict';
import test from 'node:test';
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
  for (const name of ['load', 'scale', 'three-month-operation'])
    assert.equal(suiteFor('test/' + name + '.e2e-spec.ts'), 'special');
  assert.equal(suiteFor('test/env.setup.ts'), undefined);
});

module.exports = {
  maxWorkers: 2,
  testTimeout: 60_000,
  projects: ['integration', 'e2e'].map((layer) => ({
    displayName: layer,
    rootDir: __dirname,
    testMatch: [`<rootDir>/**/*.${layer}-spec.ts`],
    testEnvironment: 'node',
    transform: { '^.+\\.ts$': 'ts-jest' },
    globalSetup: '<rootDir>/template.setup.ts',
    globalTeardown: '<rootDir>/template.teardown.ts',
    setupFiles: ['<rootDir>/env.setup.ts'],
    setupFilesAfterEnv: ['<rootDir>/postgres.setup.ts'],
  })),
};

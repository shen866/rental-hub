// @ts-check
import eslint from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import noCrossDomainWrites from './eslint-rules/no-cross-domain-writes.mjs';

export default tseslint.config(
  {
    ignores: [
      'eslint.config.mjs',
      '**/dist/**',
      '**/node_modules/**',
      'apps/api/openapi.json',
      'packages/api-client/src/generated/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    // Node 端（NestJS API）
    files: ['apps/api/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // 浏览器端（React + Vite、契约层客户端）
    files: ['apps/web/**/*.{ts,tsx}', 'packages/api-client/**/*.ts'],
    languageOptions: {
      globals: globals.browser,
      sourceType: 'module',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // 架构边界（apps/api）：域模块之间禁止直接依赖对方的内部「行为层」实现
    // （服务 / 控制器 / DTO / 工具函数）。
    // 合法跨域通道（见下方 allow 策略）：
    //   1. events 域——领域事件总线，跨域写联动的 sanctioned 通道；
    //   2. 对方的 *.module.ts——NestJS 模块类即公共 API（仅限其 exports）；
    //   3. 对方的 index.ts——域门面 barrel，只导出服务/类型，不导出模块类；
    //   4. identity/permissions.constants.ts——共享权限常量；
    //   5. 对方的 entities/**——实体属共享数据层：TypeORM 关系图是全局的，
    //      实体文件归域所有（表结构归口），但允许跨域引用。
    // 存量已清零，规则为 error 级：新增跨域依赖必须走上述通道。
    files: ['apps/api/**/*.ts'],
    plugins: {
      boundaries,
      'domain-writes': {
        rules: { 'no-cross-domain-writes': noCrossDomainWrites },
      },
    },
    settings: {
      // 固定基准目录，保证从 apps/api（pnpm -r）或根目录（lint-staged）运行结果一致
      'boundaries/root-path': import.meta.dirname,
      // 让插件能解析无扩展名的 TS 相对导入
      'import/resolver': {
        typescript: { project: 'apps/api/tsconfig.json' },
      },
      'boundaries/elements': [
        {
          type: 'domain',
          pattern: 'apps/api/src/modules/*',
          capture: ['domain'],
        },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          policies: [
            {
              from: { element: { type: 'domain' } },
              disallow: {
                to: {
                  element: {
                    type: 'domain',
                    captured: { domain: '!{{ from.element.captured.domain }}' },
                  },
                },
              },
              message:
                '跨域直接依赖（{{ from.element.captured.domain }} → {{ to.element.captured.domain }}）。跨域只允许经对方 index.ts 门面 / *.module.ts 模块类 / entities/** 数据层 / events 事件。',
            },
            {
              from: { element: { type: 'domain' } },
              allow: {
                to: [
                  // 领域事件总线是合法的跨域通道
                  {
                    element: { type: 'domain', captured: { domain: 'events' } },
                  },
                  // 对方域的公共门面、模块类、共享常量与实体数据层
                  {
                    element: {
                      type: 'domain',
                      fileInternalPath: [
                        'index.ts',
                        '*.module.ts',
                        'permissions.constants.ts',
                        'entities/**',
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
      'domain-writes/no-cross-domain-writes': [
        'error',
        {
          // 存量写入随重构逐文件收拢；不得向此列表新增条目。
          // Phase 1 将 checkouts 结算写入拆到三个服务；Phase 2 已把房间状态写入收拢到 apartments，
          // 因此移除 leases.service 条目（其余条目待 Phase 3/4/5 继续收拢）。
          allowFiles: [
            'apps/api/src/modules/apartments/apartments.service.ts',
            'apps/api/src/modules/bills/services/billing-engine.service.ts',
            'apps/api/src/modules/bills/services/bills.service.ts',
            'apps/api/src/modules/checkouts/services/checkout-void.service.ts',
            'apps/api/src/modules/checkouts/services/deposit-settlement.service.ts',
            'apps/api/src/modules/checkouts/services/lease-checkout.service.ts',
            'apps/api/src/modules/expenses/services/expense-engine.service.ts',
            'apps/api/src/modules/expenses/services/expenses.service.ts',
            'apps/api/src/modules/imports/importers/apartment-master-lease-importer.ts',
            'apps/api/src/modules/imports/importers/history-importer.ts',
            'apps/api/src/modules/master-leases/services/terminate-master-lease.service.ts',
          ],
        },
      ],
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
  {
    // 测试文件大量使用 any mock 与 supertest 响应体，放宽类型安全规则
    files: [
      '**/*.spec.ts',
      '**/*.e2e-spec.ts',
      '**/test/**/*.{ts,tsx}',
      '**/*.test.{ts,tsx}',
    ],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      // 项目未开 strictNullChecks，tsc 需要的 as HTMLElement 断言会被此规则自动删除
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    },
  },
  {
    // 构建工具配置文件（vite / vitest config）：不在 apps/web/tsconfig.json 的
    // include（仅 src）内，projectService 找不到所属工程会直接解析失败；
    // 放在末尾覆盖全局类型感知规则（如 no-floating-promises），对这类文件关闭之
    files: ['apps/web/*.config.ts'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);

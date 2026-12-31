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
    files: [
      'apps/{client,admin,guide}/**/*.{ts,tsx}',
      'packages/{ui,frontend}/src/**/*.{ts,tsx}',
      'packages/api-client/**/*.ts',
    ],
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
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '**/apps/**',
            '@rental-hub/*',
            'react-router-dom',
            '@tanstack/react-query',
          ],
        },
      ],
    },
  },
  {
    files: [
      'apps/admin/src/**/*.{ts,tsx}',
      'packages/frontend/src/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '**/apps/**',
            '**/client/src/**',
            '**/guide/src/**',
            '@rental-hub/client',
            '@rental-hub/admin',
            '@rental-hub/guide',
          ],
        },
      ],
    },
  },
  {
    files: ['apps/guide/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '**/apps/**',
            '**/client/**',
            '**/admin/**',
            '**/packages/**',
            '@rental-hub/api-client',
            '@rental-hub/frontend',
            '@rental-hub/frontend/**',
            '@rental-hub/client',
            '@rental-hub/admin',
            '@tanstack/react-query',
            'react-router-dom',
          ],
        },
      ],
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
            // 实体关系映射由 TypeORM 全局加载；业务、模块装配与公开门面只能向下依赖。
            ...[
              [
                '@(apartments|work-orders)',
                '@(rental-properties|leases|master-leases|bookings|tenants|landlords|inspections)',
              ],
              [
                '@(apartments|work-orders|rental-properties|leases|master-leases|bookings|tenants|landlords|inspections)',
                '@(accounting|deposit-accounts|bills|expenses|ledger|checkouts)',
              ],
            ].map(([lower, upper]) => ({
              from: {
                element: {
                  type: 'domain',
                  captured: { domain: lower },
                  fileInternalPath: '!entities/**',
                },
              },
              disallow: {
                to: {
                  element: { type: 'domain', captured: { domain: upper } },
                },
              },
              message:
                '下层业务不能依赖上层（{{ from.element.captured.domain }} → {{ to.element.captured.domain }}）。由最高参与层发起操作。',
            })),
          ],
        },
      ],
      'domain-writes/no-cross-domain-writes': 'error',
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
    files: ['apps/client/src/{auth,pages}/**/*.tsx', 'apps/admin/src/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSXOpeningElement[name.name=/^(button|dialog|select|textarea|footer|label|fieldset|form|details|summary)$/]',
          message: '请使用客户端公共组件，统一原型样式和交互。',
        },
        {
          selector:
            'JSXOpeningElement[name.name="input"]:not(:has(JSXAttribute[name.name="type"][value.value="hidden"]))',
          message: '请使用公共输入组件。隐藏表单值可使用原生 input。',
        },
        {
          selector:
            'CallExpression[callee.object.name="window"][callee.property.name=/^(alert|confirm|prompt)$/]',
          message: '请使用公共确认弹窗或反馈提示。',
        },
      ],
    },
  },
  {
    files: ['apps/client/src/{auth,pages,layout}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/components/business/Matrix/roomMatrix',
                '**/components/business/hero',
                '**/components/business/Picker/usePickerSearch',
              ],
              message:
                '公共样式从 @rental-hub/ui/styles 或 components/business/styles 导入；业务值从 components/business 的公共入口导入。',
            },
          ],
        },
      ],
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
    // 构建工具配置文件（vite / vitest config）：不在前端 tsconfig 的
    // include（仅 src）内，projectService 找不到所属工程会直接解析失败；
    // 放在末尾覆盖全局类型感知规则（如 no-floating-promises），对这类文件关闭之
    files: ['apps/{client,admin,guide}/*.config.ts'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);

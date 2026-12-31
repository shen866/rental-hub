import { sourceIndex } from '@rental-hub/ui/source-index';
export const sourceFor = sourceIndex(
  import.meta.glob<string>(
    [
      '../../../../packages/ui/src/**/*.tsx',
      '!../../../../packages/ui/src/SourceCode.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  ),
);

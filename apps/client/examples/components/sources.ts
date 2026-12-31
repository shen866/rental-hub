import { sourceIndex } from '@rental-hub/ui/source-index';
const lookup = sourceIndex(
  import.meta.glob<string>(
    [
      '../../../../packages/frontend/src/Notice.tsx',
      '../../src/components/business/**/*.tsx',
      '../../src/pages/rooms/RoomOptions.tsx',
      '../../src/pages/apartments/ApartmentSummary.tsx',
      '../../src/pages/leases/RangeField.tsx',
      '../../src/pages/bills/CashRecovery.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  ),
);
export function sourceFor(name: string) {
  const { path, code } = lookup(name);
  return {
    path: path.startsWith('src/') ? 'apps/client/' + path : path,
    tier: path.startsWith('src/pages/') ? '页面共享' : '业务组件',
    code,
  };
}

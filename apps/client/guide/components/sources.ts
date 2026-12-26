const sources = import.meta.glob<string>(
  [
    '../../src/components/{ui,business}/**/*.tsx',
    '../../src/pages/rooms/RoomOptions.tsx',
    '../../src/pages/apartments/ApartmentSummary.tsx',
    '../../src/pages/leases/RangeField.tsx',
    '../../src/pages/bills/CashRecovery.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);

/** 按组件文件名定位源码，兼容单文件组件和组件子目录。 */
export function sourceFor(name: string) {
  const key = Object.keys(sources).find((file) =>
    file.endsWith('/' + name + '.tsx'),
  );
  if (!key) throw new Error(`未找到组件源码 ${name}`);
  const path = key.slice('../../'.length);
  const tier = path.startsWith('src/pages/')
    ? '页面共享'
    : path.startsWith('src/components/ui/')
      ? '通用 UI'
      : '业务组件';
  return { path, tier, code: sources[key] };
}

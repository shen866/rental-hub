const sources = import.meta.glob<string>(
  [
    '../../src/components/{ui,business}/*.tsx',
    '../../src/pages/rooms/{ApartmentSummary,RoomOptions}.tsx',
    '../../src/pages/leases/RangeField.tsx',
    '../../src/pages/bills/CashRecovery.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);

const pageSources: Record<string, string> = {
  ApartmentSummary: 'pages/rooms',
  RoomOptions: 'pages/rooms',
  RangeField: 'pages/leases',
  CashRecovery: 'pages/bills',
};

/** 使用构建时收集的真实组件源码，预览时无需请求文件。 */
export function sourceFor(name: string) {
  const page = pageSources[name];
  if (page) {
    const path = 'src/' + page + '/' + name + '.tsx';
    return { path, tier: '页面共享', code: sources['../../' + path] };
  }
  const uiPath = 'src/components/ui/' + name + '.tsx';
  if (sources['../../' + uiPath])
    return { path: uiPath, tier: '通用 UI', code: sources['../../' + uiPath] };
  const businessPath = 'src/components/business/' + name + '.tsx';
  return {
    path: businessPath,
    tier: '业务组件',
    code: sources['../../' + businessPath],
  };
}

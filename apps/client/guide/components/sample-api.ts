// 仅文档构建使用此入口。示例不读取当前账号的待核对交易。
export * from '../../../../packages/api-client/src/index';
export const apartment = {
  apartmentId: 'demo',
  name: '青禾公寓',
  address: '示例路 1 号',
  addressDetail: '示例路 1 号',
  membershipId: 'guide',
  permissions: ['*'],
  accessVersion: 1,
  memberVersion: 1,
};
export const scope = {
  apartments: [
    apartment,
    { ...apartment, apartmentId: 'demo2', name: '云庭公寓' },
  ],
  queryKey: ['guide'],
  enter: () =>
    Promise.resolve({
      request: {},
      cash: { reconcile: () => Promise.resolve({ matched: true }) },
    }),
};
/** 仅原交易核对示例展示待确认收款。 */
export function pendingCash(id: string) {
  if (id === 'guide-cash')
    return {
      receipt: {
        kind: 'collection',
        method: 'BANK_TRANSFER',
        requestId: 'DEMO-001',
        amount: 2400,
      },
    };
}

import { createHash } from 'node:crypto';
/** 内容指纹不包含工作表行号，移动记录不会改变来源身份。 */
export function historyFingerprint(value: object): string {
  return createHash('sha256')
    .update(
      JSON.stringify(value, (key, item: unknown) =>
        key === 'rowNumber' ? undefined : item,
      ),
    )
    .digest('hex');
}
export const emptyStats = (): Record<string, number> => ({
  rooms: 0,
  tenants: 0,
  leases: 0,
  bills: 0,
  meterReadings: 0,
  deposits: 0,
  skipped: 0,
  totalAmount: 0,
  openingPaid: 0,
  reduction: 0,
  outstanding: 0,
  unverified: 0,
  depositBalance: 0,
  awaitingHandover: 0,
});

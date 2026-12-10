import { resolveWorkbookRows } from '../workbook/apartment-workbook';
import { cycleMonths, standardFeesForCycle } from './lease-fees';

it('月付沿用费用月价，保留零值和台账覆盖金额', () => {
  const { leases } = resolveWorkbookRows({
    apartments: [
      {
        rowNumber: 2,
        defaultMonthlyManagementFee: 11.11,
        defaultMonthlyNetworkFee: 20,
        defaultMonthlySanitationFee: 8,
      },
    ],
    leases: [
      { rowNumber: 2, rentCycle: '月付' },
      { rowNumber: 3, monthlyNetworkFee: 0, managementFee: 22 },
    ],
  });
  expect(standardFeesForCycle(leases[0], cycleMonths('月付'))).toMatchObject({
    managementFee: 11.11,
    networkFee: 20,
    sanitationFee: 8,
  });
  expect(standardFeesForCycle(leases[1], 1)).toMatchObject({
    networkFee: 0,
    managementFee: 22,
  });
  expect(leases[0].managementFee).toBeUndefined();
});

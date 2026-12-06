import { resolveWorkbookRows } from './apartment-workbook';
import { cycleMonths, standardFeesForCycle } from './lease-fees';

it.each([
  ['月付', 1],
  ['季付', 3],
  ['年付', 12],
] as const)(
  '按%s将三项月费换算为每期金额，保留零值和旧版每期覆盖',
  (rentCycle, months) => {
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
        { rowNumber: 2, rentCycle },
        { rowNumber: 3, monthlyNetworkFee: 0, managementFee: 22 },
      ],
    });
    expect(
      standardFeesForCycle(leases[0], cycleMonths(rentCycle)),
    ).toMatchObject({
      managementFee: Number((11.11 * months).toFixed(2)),
      networkFee: 20 * months,
      sanitationFee: 8 * months,
    });
    expect(standardFeesForCycle(leases[1], months)).toMatchObject({
      networkFee: 0,
      managementFee: 22,
    });
    expect(leases[0].managementFee).toBeUndefined();
  },
);

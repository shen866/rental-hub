import { zipSync } from 'fflate';
import type { MigrationBatchRows } from '../types/migration-batch.type';

/** 每个有效拿房合同对应一个工作簿，序号可区分名称清洗后重名的文件。 */
export function apartmentArchive(
  rows: MigrationBatchRows,
  build: (rows: MigrationBatchRows) => Buffer,
) {
  const groups = new Map<string, Required<MigrationBatchRows>>(
    rows.apartments.map((apartment) => [
      apartment.apartmentCode!,
      {
        apartments: [apartment],
        leases: [],
        rooms: [],
        openingBills: [],
      },
    ]),
  );
  for (const sheet of ['rooms', 'leases', 'openingBills'] as const) {
    for (const row of rows[sheet] ?? []) {
      const group = groups.get(row.apartmentCode!);
      if (!group) throw new Error('导出行缺少对应公寓');
      group[sheet].push(row);
    }
  }
  const files = Object.fromEntries(
    [...groups.values()].map((group, index) => {
      const apartment = group.apartments[0];
      const name = (
        apartment.apartmentName || apartment.apartmentCode!
      ).replace(/[^\p{L}\p{N}_-]/gu, '_');
      return [
        `${index + 1}-${name}.xlsx`,
        build({
          apartments: group.apartments.map((row) => ({
            ...row,
            apartmentCode: undefined,
          })),
          rooms: group.rooms.map((row) => ({
            ...row,
            apartmentCode: undefined,
          })),
          leases: group.leases.map((row) => ({
            ...row,
            apartmentCode: undefined,
          })),
          openingBills: group.openingBills.map((row) => ({
            ...row,
            apartmentCode: undefined,
          })),
        }),
      ];
    }),
  );
  return Buffer.from(zipSync(files, { level: 0 }));
}

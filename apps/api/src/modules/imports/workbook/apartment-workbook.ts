import { BadRequestException } from '@nestjs/common';
import {
  standardFeeRates,
  utilityDefaults,
} from '../billing/apartment-lease-defaults';
import type { MigrationBatchRows } from '../types/migration-batch.type';

/** 跨表比较公寓编号时忽略首尾空白和大小写。 */
export function normalizeApartmentCode(code: string): string {
  return code.trim().toLowerCase();
}

/** 工作簿只允许一栋公寓。未填写编号时由调用方根据目标公寓补齐。 */
export function workbookApartmentCode(rows: MigrationBatchRows) {
  if (rows.apartments.length > 1)
    throw new BadRequestException('一个文件只能迁入一个公寓，请按公寓拆分文件');
  const entries = [
    ...rows.apartments,
    ...(rows.rooms ?? []),
    ...rows.leases,
    ...(rows.openingBills ?? []),
  ];
  const codes = entries.flatMap((row) =>
    row.apartmentCode ? [row.apartmentCode] : [],
  );
  if (new Set(codes.map(normalizeApartmentCode)).size > 1)
    throw new BadRequestException('文件包含多个公寓编号，请按公寓拆分文件');
  return codes.at(0);
}

/** 保留草稿中的空值，每次校验和提交前按最新公寓配置计算租约实际费率。 */
export function resolveWorkbookRows(
  rows: MigrationBatchRows,
  assignedCode?: string,
): MigrationBatchRows {
  const workbookCode = workbookApartmentCode(rows);
  const code = assignedCode ?? workbookCode;
  const roomsBySourceRef = new Map(
    rows.leases
      .filter((row) => row.newLeaseRef)
      .map((row) => [row.newLeaseRef, row.roomNo]),
  );
  const occupiedRooms = new Set(rows.leases.map((row) => row.roomNo));
  const apartment = rows.apartments[0];
  return {
    ...rows,
    apartments: rows.apartments.map((row) => ({ ...row, apartmentCode: code })),
    rooms: rows.rooms?.map((row) => ({
      ...row,
      status: row.status ?? (occupiedRooms.has(row.roomNo) ? '已租' : '空置'),
      apartmentCode: code,
    })),
    openingBills: rows.openingBills?.map((row) => ({
      ...row,
      roomNo:
        row.roomNo ??
        (row.leaseRef ? roomsBySourceRef.get(row.leaseRef) : undefined),
      apartmentCode: code,
    })),
    leases: rows.leases.map((row) => {
      const lease = { ...row, apartmentCode: code };
      for (const [source, target] of utilityDefaults) {
        if (lease[target] == null && apartment?.[source] != null)
          lease[target] = apartment[source];
      }
      for (const {
        monthly,
        periodic,
        defaultMonthly,
        defaultPeriodic,
      } of standardFeeRates) {
        if (lease[monthly] != null || lease[periodic] != null) continue;
        if (apartment?.[defaultMonthly] != null)
          lease[monthly] = apartment[defaultMonthly];
        else if (apartment?.[defaultPeriodic] != null)
          lease[periodic] = apartment[defaultPeriodic];
      }
      return lease;
    }),
  };
}

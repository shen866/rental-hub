import type { ApartmentImportRow } from '../types/apartment-row.type';
import type { ImportBatchRow } from '../types/history-row.type';

/**
 * 合并迁入的跨工作表关联（格式校验阶段，纯函数）。
 * 租约行的公寓编号优先匹配同文件「公寓台账」行（同事务先落公寓，跳过「须已交付」前置），
 * 未命中的编号留待数据库校验阶段兜底（须命中已迁入公寓的 apartments.code）。
 */

/** 归一化编号：跨工作表关联不区分大小写、忽略首尾空白 */
export function normalizeApartmentCode(code: string): string {
  return code.trim().toLowerCase();
}

/** 同文件公寓台账行已填写的编号集合（归一化后） */
export function inFileApartmentCodeSet(
  apartmentRows: ApartmentImportRow[],
): Set<string> {
  return new Set(
    apartmentRows
      .map((row) => row.apartmentCode)
      .filter((code): code is string => !!code)
      .map(normalizeApartmentCode),
  );
}

/** 租约行编号命中同文件公寓台账的行号集合：这些行跳过 DB 编号解析与「公寓须已交付」前置 */
export function leaseRowsMatchedInFile(
  apartmentRows: ApartmentImportRow[],
  leaseRows: ImportBatchRow[],
): Set<number> {
  const codes = inFileApartmentCodeSet(apartmentRows);
  return new Set(
    leaseRows
      .filter(
        (row) =>
          row.apartmentCode &&
          codes.has(normalizeApartmentCode(row.apartmentCode)),
      )
      .map((row) => row.rowNumber),
  );
}

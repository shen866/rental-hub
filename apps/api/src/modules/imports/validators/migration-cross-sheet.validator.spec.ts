import {
  inFileApartmentCodeSet,
  leaseRowsMatchedInFile,
  normalizeApartmentCode,
} from './migration-cross-sheet.validator';
import type { ApartmentImportRow } from '../types/apartment-row.type';
import type { ImportBatchRow } from '../types/history-row.type';

const apartmentRow = (
  values: Partial<ApartmentImportRow> = {},
): ApartmentImportRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  ...values,
});

const leaseRow = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  roomNo: '0101',
  ...values,
});

describe('migration-cross-sheet（跨工作表编号关联，格式校验阶段纯函数）', () => {
  it('编号归一化：忽略首尾空白与不区分大小写', () => {
    expect(normalizeApartmentCode(' Gy001 ')).toBe('gy001');
  });

  it('同文件公寓编号集合只收录已填写的编号', () => {
    const codes = inFileApartmentCodeSet([
      apartmentRow(),
      apartmentRow({ rowNumber: 3, apartmentCode: ' gy002 ' }),
      apartmentRow({ rowNumber: 4, apartmentCode: undefined }),
    ]);
    expect(codes).toEqual(new Set(['gy001', 'gy002']));
  });

  it('租约行编号命中同文件公寓行（不区分大小写）时纳入同文件命中集合', () => {
    const matched = leaseRowsMatchedInFile(
      [apartmentRow(), apartmentRow({ rowNumber: 3, apartmentCode: 'GY002' })],
      [
        leaseRow(),
        leaseRow({ rowNumber: 3, apartmentCode: 'gy002' }),
        leaseRow({ rowNumber: 4, apartmentCode: 'GY999' }),
        leaseRow({ rowNumber: 5, apartmentCode: undefined }),
      ],
    );
    expect(matched).toEqual(new Set([2, 3]));
  });

  it('公寓台账为空时无同文件命中，全部留待数据库校验兜底', () => {
    const matched = leaseRowsMatchedInFile(
      [],
      [leaseRow(), leaseRow({ rowNumber: 3, apartmentCode: 'GY999' })],
    );
    expect(matched).toEqual(new Set());
  });
});

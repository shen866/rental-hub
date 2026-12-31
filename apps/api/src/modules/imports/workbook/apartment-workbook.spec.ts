import {
  normalizeApartmentCode,
  resolveWorkbookRows,
  workbookApartmentCode,
} from './apartment-workbook';

const apartment = {
  rowNumber: 2,
  apartmentName: '公寓甲',
  apartmentCode: 'GY001',
};
const lease = { rowNumber: 2, roomNo: '101' };

describe('单栋公寓迁入工作簿', () => {
  it('编号比较忽略首尾空白和大小写，解析后的租约沿用公寓编号', () => {
    expect(normalizeApartmentCode(' Gy001 ')).toBe('gy001');
    const rows = resolveWorkbookRows({
      apartments: [apartment],
      leases: [{ ...lease, apartmentCode: ' gy001 ' }],
    });
    expect(rows.leases[0].apartmentCode).toBe('GY001');
  });

  it('即使编号相同也拒绝多条公寓记录', () => {
    expect(() =>
      workbookApartmentCode({
        apartments: [apartment, { ...apartment, rowNumber: 3 }],
        leases: [],
      }),
    ).toThrow('一个文件只能迁入一个公寓');
  });

  it.each(['rooms', 'leases', 'openingBills'] as const)(
    '拒绝 %s 表引用另一栋公寓，即使已经指定目标编号',
    (sheet) => {
      const other = { rowNumber: 2, roomNo: '101', apartmentCode: 'GY002' };
      expect(() =>
        resolveWorkbookRows(
          {
            apartments: [apartment],
            leases: [],
            [sheet]: [other],
          },
          'GY001',
        ),
      ).toThrow('文件包含多个公寓编号');
    },
  );

  it('无公寓台账时也要核对房间和租约的编号', () => {
    expect(() =>
      workbookApartmentCode({
        apartments: [],
        rooms: [{ ...lease, apartmentCode: 'GY001' }],
        leases: [{ ...lease, apartmentCode: 'GY999' }],
      }),
    ).toThrow('文件包含多个公寓编号');
  });

  it('补录时缺少编号的各表使用目标公寓编号，原始草稿保持不变', () => {
    const draft = {
      apartments: [],
      rooms: [{ ...lease }],
      leases: [{ ...lease }],
      openingBills: [{ rowNumber: 2 }],
    };
    expect(workbookApartmentCode(draft)).toBeUndefined();
    const rows = resolveWorkbookRows(draft, 'GY001');
    expect(rows.rooms?.[0].apartmentCode).toBe('GY001');
    expect(rows.leases[0].apartmentCode).toBe('GY001');
    expect(rows.openingBills?.[0].apartmentCode).toBe('GY001');
    expect(workbookApartmentCode(draft)).toBeUndefined();
  });
});

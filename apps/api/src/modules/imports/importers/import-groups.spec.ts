import { groupImportRows } from './import-groups';

describe('导入依赖单元', () => {
  it('同一租约、房间和共享租客的记录必须一起提交', () => {
    const groups = groupImportRows({
      leases: [
        {
          rowNumber: 2,
          apartmentName: 'A',
          roomNo: '1',
          leaseRef: 'L1',
          tenantPhone: '13800000001',
        },
        {
          rowNumber: 3,
          apartmentName: 'A',
          roomNo: '2',
          leaseRef: 'L2',
          tenantPhone: '13800000001',
        },
        {
          rowNumber: 4,
          apartmentName: 'A',
          roomNo: '3',
          leaseRef: 'L3',
          tenantPhone: '13800000002',
        },
      ],
      bills: [
        { rowNumber: 2, apartmentName: 'A', leaseRef: 'L1', billRef: 'B1' },
      ],
      readings: [{ rowNumber: 2, apartmentName: 'A', roomNo: '2' }],
    });
    expect(groups.map((group) => group.locations.length).sort()).toEqual([
      1, 4,
    ]);
    expect(
      groups
        .find((group) => group.data.bills.length)
        ?.data.leases.map((row) => row.leaseRef),
    ).toEqual(['L1', 'L2']);
  });
  it('缺少关联编号时保守阻止同一公寓的部分提交', () => {
    const groups = groupImportRows({
      leases: [
        { rowNumber: 2, apartmentName: 'A', leaseRef: 'L1' },
        { rowNumber: 3, apartmentName: 'B', leaseRef: 'L2' },
      ],
      bills: [{ rowNumber: 2, apartmentName: 'a' }],
      readings: [],
    });
    expect(groups.map((group) => group.locations.length).sort()).toEqual([
      1, 2,
    ]);
  });
  it('补录时账单与未指定租约的读数仍按已有房间关系共同提交', () => {
    const groups = groupImportRows(
      {
        leases: [],
        bills: [{ rowNumber: 2, apartmentName: 'A', leaseRef: 'L1' }],
        readings: [{ rowNumber: 2, apartmentName: 'A', roomNo: '101' }],
      },
      [{ apartmentName: 'A', leaseRef: 'L1', roomNo: '101', tenantId: 'T1' }],
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].locations).toHaveLength(2);
  });
});

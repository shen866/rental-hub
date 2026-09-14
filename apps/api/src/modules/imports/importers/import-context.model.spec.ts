import { importContextScope } from './import-context.model';

const UUID_A = '3f8c4f0e-1c47-4a5e-9d2a-0f4c6f1b2a01';
const UUID_B = '5a1d8b6c-9e2f-4c3a-b7d8-1a2b3c4d5e02';

describe('importContextScope', () => {
  it('提取三种行引用的公寓、房间与 UUID 租约并去重', () => {
    const scope = importContextScope({
      leases: [
        {
          rowNumber: 2,
          apartmentName: ' 幸福公寓 ',
          roomNo: '101',
          leaseRef: 'L-001',
        },
        {
          rowNumber: 3,
          apartmentName: '幸福公寓',
          roomNo: ' 101 ',
          leaseRef: UUID_A,
        },
      ],
      bills: [
        {
          rowNumber: 4,
          apartmentName: '阳光公寓',
          leaseRef: 'L-001',
        },
      ],
      readings: [
        {
          rowNumber: 5,
          apartmentName: '幸福公寓',
          roomNo: 'A-101',
          leaseRef: UUID_B,
        },
      ],
    });
    // 房号保留原始大小写：导入器按区分大小写精确匹配
    expect(scope).toEqual({
      apartmentNames: ['幸福公寓', '阳光公寓'],
      roomNos: ['101', 'A-101'],
      leaseRefIds: [UUID_A, UUID_B],
    });
  });

  it('非 UUID 的租约编号不进入系统租约范围', () => {
    const scope = importContextScope({
      leases: [{ rowNumber: 2, apartmentName: '幸福公寓', leaseRef: '历史-1' }],
      bills: [
        { rowNumber: 3, apartmentName: '幸福公寓', leaseRef: 'NOT-A-UUID' },
      ],
      readings: [],
    });
    expect(scope.leaseRefIds).toEqual([]);
  });

  it('空文件与缺省字段返回空范围', () => {
    const scope = importContextScope({
      leases: [],
      bills: [],
      readings: [],
    });
    expect(scope).toEqual({ apartmentNames: [], roomNos: [], leaseRefIds: [] });
  });
});

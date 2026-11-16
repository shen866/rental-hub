import { OperationImporter } from './operation-importer';

describe('出租单元迁入房态', () => {
  const importer = new OperationImporter({} as never, {} as never, {} as never);
  const room = { rowNumber: 2, apartmentCode: 'GY001', roomNo: '101' };

  it.each(['待生效', '空置', '已租', '已退出', '待收房', '可出租', '在租'])(
    '接受 %s',
    (status) => {
      expect(importer.check([{ ...room, status }], [])).toEqual([]);
    },
  );

  it.each(['已预订', '已预定', '退租整备中', '退租处理中', '装修中', '维护中'])(
    '拒绝 %s',
    (status) => {
      expect(importer.check([{ ...room, status }], [])).toEqual([
        {
          sheet: 'rooms',
          rowNumber: 2,
          field: 'status',
          message: '当前房态须为待生效、空置、已租、已退出',
        },
      ]);
    },
  );
});

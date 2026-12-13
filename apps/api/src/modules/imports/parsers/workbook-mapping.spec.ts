import * as XLSX from 'xlsx';
import { HistoryExcelParser } from './history-excel.parser';
import { routeWorkbook } from './workbook-routing';

const parser = new HistoryExcelParser();

/** 构造从 C4 开始的原表与辅助表，并生成与该文件绑定的映射。 */
function fixture(headers: string[] = ['房号', '房态', '备注']) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(sheet, [headers, [1, '空置', '仅供核对']], {
    origin: 'C4',
  });
  sheet['!ref'] = 'C4:E5';
  sheet.C5.z = '000';
  XLSX.utils.book_append_sheet(book, sheet, '业务明细');
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([['使用说明']]),
    '说明',
  );
  const buffer = XLSX.write(book, {
    type: 'buffer',
    bookType: 'xlsx',
  }) as Buffer;
  const { preview } = routeWorkbook(parser.readWorkbook(buffer), buffer);
  const plan = {
    digest: preview.digest,
    sheets: [
      { name: '业务明细', target: 'rooms', fields: ['roomNo', 'status', ''] },
      { name: '说明', target: '', fields: [] as string[] },
    ],
  };
  return { buffer, preview, plan };
}

describe('自有台账识别与列映射', () => {
  it.each([
    [
      '公寓列表',
      'apartments',
      ['房东合同押金', '房东押金余额', '默认月网费'],
      ['depositAmount', 'depositPaidAmount', 'defaultMonthlyNetworkFee'],
    ],
    [
      '房间列表',
      'rooms',
      ['卧室间数', '卫生间数量', '客厅数量'],
      ['bedroomCount', 'bathroomCount', 'livingRoomCount'],
    ],
    [
      '租约台账',
      'leases',
      ['承租人姓名', '电费单价（元/度）', '上期电表读数', '月费：车位费'],
      ['tenantName', 'powerUnitPrice', 'powerBaseline', 'monthlyFee:车位费'],
    ],
    [
      '费用清单',
      'openingBills',
      ['账单总额', '已结算金额', '付款截止日期'],
      ['amount', 'settledAmount', 'dueDate'],
    ],
    [
      '拿房记录',
      'apartments',
      ['房主电话', '每月给房东多少钱'],
      ['landlordPhone', 'rentAmount'],
    ],
    [
      '房型记录',
      'rooms',
      ['几室', '几厅', '几卫'],
      ['bedroomCount', 'livingRoomCount', 'bathroomCount'],
    ],
    [
      '出租记录',
      'leases',
      ['谁租的', '几号交租', '一度电多少钱', '上次电表数'],
      ['tenantName', 'paymentDay', 'powerUnitPrice', 'powerBaseline'],
    ],
    [
      '收支记录',
      'openingBills',
      ['这单多少钱', '已经结了多少钱', '最晚哪天交'],
      ['amount', 'settledAmount', 'dueDate'],
    ],
  ] as const)('识别%s中的常见表头', (name, target, headers, expected) => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([[...headers], headers.map(() => 1)]),
      name,
    );
    const [source] = routeWorkbook(book, Buffer.alloc(0)).preview.sheets;
    expect(source.suggestedTarget).toBe(target);
    expect(source.suggestions.find((s) => s.target === target)?.fields).toEqual(
      expected,
    );
  });
  it.each([
    [['房租'], ['rentAmount']],
    [['整租租金'], ['rentAmount']],
    [
      ['房租', '整租租金'],
      ['', 'rentAmount'],
    ],
  ])('在公寓详情中匹配租金字段 %j', (headers, expected) => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(headers.map((h) => [h, 3200]));
    XLSX.utils.book_append_sheet(book, sheet, '公寓详情');
    const [source] = routeWorkbook(book, Buffer.alloc(0)).preview.sheets;
    expect(source.suggestedTarget).toBe('apartments');
    expect(
      source.suggestions.find((s) => s.target === 'apartments')?.fields,
    ).toEqual(expected);
  });
  it.each(['公寓台账', '租约台账'])(
    '旧版%s的已出账月份不能被忽略、当作月费或直接改映射为结清月份',
    (name) => {
      const book = XLSX.utils.book_new();
      const headers =
        name === '公寓台账'
          ? ['公寓名称', '整租租金', '已出账至月份']
          : ['房间号', '租金', '已出账至月份'];
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([headers, ['001', 1500, 202611]]),
        name,
      );
      const file = XLSX.write(book, {
        type: 'buffer',
        bookType: 'xlsx',
      }) as Buffer;
      const { workbookReview } = parser.parseBatchWorkbook(file);
      expect(workbookReview.mapping[0].fields[2]).toBe('');
      expect(workbookReview.issues).toContainEqual(
        expect.stringContaining('账单已结清月份'),
      );
      workbookReview.mapping[0].fields[2] = 'settledThroughMonth';
      expect(() =>
        parser.parseBatchWorkbook(file, {
          digest: workbookReview.digest,
          sheets: workbookReview.mapping,
        }),
      ).toThrow('已出账至月份');
    },
  );

  it('将分区登记表的标签与下方原值合成一套公寓，旧版房东总表保留供核对', () => {
    const buffer = parser.buildMigrationWorkbook({
      apartments: [
        {
          rowNumber: 2,
          apartmentName: '测试公寓',
          landlordName: '测试房东',
          address: '测试地址',
          startDate: '2026-06-01',
          endDate: '2029-05-31',
          rentAmount: 4000,
          defaultManagementFee: 0,
          settledThroughMonth: '2026-11',
        },
      ],
      rooms: [{ rowNumber: 2, roomNo: '001' }],
      leases: [],
      openingBills: [],
    });
    const book = parser.readWorkbook(buffer);
    const sheet = book.Sheets['公寓台账'];
    const extraRow = XLSX.utils.decode_range(sheet['!ref']!).e.r + 2;
    XLSX.utils.sheet_add_aoa(
      sheet,
      [
        ['房东总表'],
        ['总表水费单价', '总表水表读数（对账，可选）'],
        [3.5, 120],
      ],
      { origin: `A${extraRow}` },
    );
    sheet['!merges']!.push(
      XLSX.utils.decode_range(`A${extraRow}:E${extraRow}`),
    );
    const file = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    const { preview } = routeWorkbook(parser.readWorkbook(file), file);
    const [form] = preview.sheets;
    expect(form.headers.slice(-2)).toEqual([
      '总表水费单价',
      '总表水表读数（对账，可选）',
    ]);
    expect(form.samples.slice(-2)).toEqual(['3.5', '120']);
    expect(form.suggestedTarget).toBe('apartments');
    const sheets = preview.sheets.map((source) => ({
      name: source.name,
      ...source.suggestions.find(
        ({ target }) => target === source.suggestedTarget,
      )!,
    }));
    expect(sheets[0].fields.slice(-2)).toEqual(['', '']);
    const rows = parser.parseBatchWorkbook(file, {
      digest: preview.digest,
      sheets,
    }).rows;
    expect(rows.apartments).toHaveLength(1);
    expect(rows.apartments[0]).toMatchObject({
      apartmentName: '测试公寓',
      landlordName: '测试房东',
      rentAmount: 4000,
      defaultManagementFee: 0,
      settledThroughMonth: '2026-11',
      startDate: '2026-06-01',
    });
    expect(rows.rooms?.map(({ roomNo }) => roomNo)).toEqual(['001']);
  });
  it('分区内出现第二行数据时指出原行，避免漏导', () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ['房源信息'],
      ['项目名称', '业主'],
      ['测试公寓', '测试房东'],
      ['第二套', '第二位房东'],
      ['拿房信息'],
      ['拿房日期', '拿房租金'],
      ['2026-01-01', 4000],
    ]);
    sheet['!merges'] = ['A1:B1', 'A5:B5'].map((ref) =>
      XLSX.utils.decode_range(ref),
    );
    XLSX.utils.book_append_sheet(book, sheet, '来源表');
    expect(() => routeWorkbook(book, Buffer.alloc(0))).toThrow('第 4 行');
  });
  it('按别名推荐目标，保留显示格式、源行号并显式跳过辅助表', () => {
    const { buffer, preview, plan } = fixture();
    expect(preview.sheets[0]).toMatchObject({
      suggestedTarget: 'rooms',
      samples: ['001', '空置', '仅供核对'],
    });
    expect(
      preview.sheets[0].suggestions.find((s) => s.target === 'rooms')?.fields,
    ).toEqual(['roomNo', 'status', '']);
    expect(parser.parseBatchWorkbook(buffer, plan).rows.rooms).toEqual([
      { rowNumber: 5, roomNo: '001', status: '空置' },
    ]);
  });
  it('表类型并列、同字段冲突和金额语义不明时均留空', () => {
    const { preview } = fixture(['房号', '房间号', '押金']);
    expect(preview.sheets[0].suggestedTarget).toBe('');
    expect(
      preview.sheets[0].suggestions.every(({ fields }) =>
        fields.every((field) => !field),
      ),
    ).toBe(true);
  });
  it.each([
    [
      '文件摘要',
      (p: ReturnType<typeof fixture>['plan']) => (p.digest = 'a'.repeat(64)),
    ],
    ['遗漏工作表', (p: ReturnType<typeof fixture>['plan']) => p.sheets.pop()],
    [
      '缺少必填列',
      (p: ReturnType<typeof fixture>['plan']) => (p.sheets[0].fields[0] = ''),
    ],
    [
      '同名目标列',
      (p: ReturnType<typeof fixture>['plan']) =>
        (p.sheets[0].fields[2] = 'roomNo'),
    ],
    [
      '系统字段',
      (p: ReturnType<typeof fixture>['plan']) =>
        (p.sheets[0].fields[2] = 'leaseRef'),
    ],
    [
      '重复目标表',
      (p: ReturnType<typeof fixture>['plan']) => (p.sheets[1].target = 'rooms'),
    ],
  ])('拒绝无效映射：%s', (_label, change) => {
    const { buffer, plan } = fixture();
    change(plan);
    expect(() => parser.parseBatchWorkbook(buffer, plan)).toThrow();
  });
});

const routeCases = [
  {
    label: '公寓',
    target: 'apartments',
    headers: ['项目名称', '业主', '拿房日期', '拿房到期日', '拿房租金'],
    values: ['青禾', '林女士', '2026-01-01', '2029-01-01', 3200],
    expected: { apartmentName: '青禾', rentAmount: 3200 },
  },
  {
    label: '房间',
    target: 'rooms',
    headers: ['房号', '房态'],
    values: ['001', '空置'],
    expected: { roomNo: '001', status: '空置' },
  },
  {
    label: '租约',
    target: 'leases',
    headers: ['房号', '月租', '起租日', '水表底数', '电表底数'],
    values: ['002', 2200, '2026-01-01', 0, 18],
    expected: { roomNo: '002', rentAmount: 2200, waterBaseline: 0 },
  },
  {
    label: '账单',
    target: 'openingBills',
    headers: [
      '收付方向',
      '费用类型',
      '费用账期',
      '账单金额',
      '付款截止日',
      '已结清金额',
    ],
    values: ['应付', '租金', '2026-10', 3200, '2026-10-01', 0],
    expected: { direction: '应付', amount: 3200 },
  },
] as const;

describe.each(routeCases)(
  '$label 工作表分流和解析',
  ({ label, target, headers, values, expected }) => {
    it.each(['detail', 'list'] as const)(
      '按 %s 布局分派，重放映射可得到相同记录',
      (kind) => {
        const book = XLSX.utils.book_new();
        const name = label + (kind === 'detail' ? '详情' : '列表');
        const data =
          kind === 'detail'
            ? headers.map((h, i) => [h, values[i]])
            : [[...headers], [...values]];
        XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), name);
        const file = XLSX.write(book, {
          type: 'buffer',
          bookType: 'xlsx',
        }) as Buffer;
        const { rows, workbookReview: review } =
          parser.parseBatchWorkbook(file);
        expect(review.sheets[0]).toMatchObject({
          layout: kind,
          suggestedTarget: target,
        });
        expect(review.issues).toEqual([]);
        expect(rows[target]).toHaveLength(1);
        expect(rows[target]?.[0]).toMatchObject(expected);
        expect(
          parser.parseBatchWorkbook(
            file,
            { digest: review.digest, sheets: review.mapping },
            review.sheets,
          ).rows,
        ).toEqual(rows);
      },
    );
  },
);

it('保留旧草稿按原表头选定的列，即使新分流会将该表识别为纵向详情', () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['房号', '备注'],
      ['房态', '空置'],
    ]),
    '出租单元',
  );
  const file = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const { workbookReview } = parser.parseBatchWorkbook(file);
  const legacy = {
    ...workbookReview.sheets[0],
    layout: undefined,
    headers: ['房号', '备注'],
  };
  const selection = {
    digest: workbookReview.digest,
    sheets: [{ name: '出租单元', target: 'rooms', fields: ['roomNo', ''] }],
  };
  expect(workbookReview.sheets[0].layout).toBe('detail');
  const replay = parser.parseBatchWorkbook(file, selection, [legacy]);
  expect(replay.workbookReview.sheets[0].layout).toBe('list');
  expect(replay.rows.rooms).toEqual([{ rowNumber: 2, roomNo: '房态' }]);
});

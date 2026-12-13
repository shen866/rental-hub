import * as XLSX from 'xlsx';
import {
  allowedModelAddress,
  catalogModels,
  fetchCatalog,
  ask,
  answer,
  endpoint,
  payload,
  type Provider,
} from './provider';
import { applyReview } from './regions';
import { decideReview } from './decision';
import { recognize } from './reader';
import { recommend, nearby } from './assistant';

const model: Provider = {
  format: 'chat',
  url: 'https://example.org/model',
  apiKey: 'fixture',
  model: 'a',
  contextWindow: 4096,
  maxOutputTokens: 512,
  timeoutSeconds: 3,
  maxCalls: 1,
};
const text = '{"ok":true}';
describe('非流式模型适配器', () => {
  it('读取兼容模型目录并去重，拒绝未预设的地址和错误的响应结构', async () => {
    expect(
      catalogModels({
        data: [
          {
            id: 'deepseek-flash',
            context_window: 1048576,
            max_output_tokens: 393216,
          },
          null,
          { id: 'deepseek-flash' },
          { id: 'bad id' },
          {
            id: 'deepseek-v4-pro',
            context_length: '131072',
            max_completion_tokens: -42,
          },
        ],
      }),
    ).toEqual([
      { id: 'deepseek-flash', contextWindow: 1048576, maxOutputTokens: 393216 },
      { id: 'deepseek-v4-pro', contextWindow: 131072 },
    ]);
    expect(catalogModels({ data: [] })).toEqual([]);
    expect(() => catalogModels({ error: 'failed' })).toThrow();
    await expect(
      fetchCatalog('https://example.org/chat/completions', 'fixture'),
    ).rejects.toThrow('仅支持预设厂商');
  });
  it('只允许固定预设通过透明代理虚拟网段访问', () => {
    const official = new URL('https://api.deepseek.com/chat/completions');
    expect(allowedModelAddress(official, '198.18.0.43')).toBe(true);
    expect(allowedModelAddress(official, '198.19.1.2')).toBe(true);
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '169.254.169.254',
      '::1',
      '::ffff:192.168.1.1',
    ])
      expect(allowedModelAddress(official, address)).toBe(false);
    for (const url of [
      model.url,
      'https://api.deepseek.com/other',
      'https://api.deepseek.com.example.org/chat/completions',
    ])
      expect(allowedModelAddress(new URL(url), '198.18.0.43')).toBe(false);
  });
  it('适配 MiMo 密钥请求头和 MiniMax 思考输出，兼容网关保持标准参数', () => {
    const mimo = payload(
      { ...model, url: 'https://api.xiaomimimo.com/v1/chat/completions' },
      'hello',
    );
    expect(mimo.headers['api-key']).toBe('fixture');
    expect(mimo.headers.authorization).toBeUndefined();
    const mini = payload(
      {
        ...model,
        url: 'https://api.minimax.cn/v1/chat/completions',
        model: 'MiniMax-M3.1-Flash',
      },
      'hello',
    );
    expect(mini.body).toMatchObject({
      reasoning_split: true,
      reasoning_effort: 'low',
    });
    expect(payload(model, 'hello').body).not.toHaveProperty('reasoning_split');
  });
  it('自定义 JSON 仅替换结构化占位符，支持自定义密钥头和数组路径', () => {
    const options = {
      ...model,
      format: 'custom' as const,
      keyHeader: 'X-Model-Key',
      responsePath: 'data.0.text',
      requestTemplate:
        '{"engine":"{{model}}","input":"{{prompt}}","limit":"{{maxTokens}}"}',
    };
    const { body, headers } = payload(options, 'a"b');
    expect(body).toEqual({ engine: 'a', input: 'a"b', limit: 512 });
    expect(headers['x-model-key']).toBe('fixture');
    expect(answer('custom', { data: [{ text }] }, options.responsePath)).toBe(
      text,
    );
    expect(answer('custom', { ok: true }, '$')).toBe(text);
    expect(() => answer('custom', {}, 'constructor.name')).toThrow();
    expect(() => payload({ ...options, keyHeader: 'Host' }, 'x')).toThrow();
    expect(() => payload({ ...options, requestTemplate: '{}' }, 'x')).toThrow();
    expect(() =>
      payload(
        {
          ...options,
          requestTemplate: '{"key":"{{prompt}}","apiKey":"plain"}',
        },
        'x',
      ),
    ).toThrow();
  });
  it.each([
    [
      'chat',
      { choices: [{ message: { content: text } }] },
      'authorization',
      'messages',
    ],
    [
      'responses',
      {
        output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
      },
      'authorization',
      'input',
    ],
    [
      'anthropic',
      { content: [{ type: 'text', text }] },
      'x-api-key',
      'messages',
    ],
    [
      'gemini',
      { candidates: [{ content: { parts: [{ text }] } }] },
      'x-goog-api-key',
      'contents',
    ],
  ] as const)('%s 只在指定请求头携带密钥', (format, response, key, field) => {
    const { body, headers } = payload({ ...model, format }, 'hello');
    expect(headers[key]).toContain('fixture');
    expect(body).toHaveProperty(field);
    expect(JSON.stringify(body)).not.toContain('fixture');
    expect(answer(format, response)).toBe(text);
    expect(() => answer(format, {})).toThrow();
  });
  it('拒绝私网和带凭证地址，请求超窗时不联网', async () => {
    for (const url of [
      'http://example.org',
      'https://[::1]',
      'https://localhost',
      'https://10.1.1.1',
      'https://example.org/?key=abc',
      'https://user@example.org',
    ])
      expect(() => endpoint({ ...model, url })).toThrow();
    await expect(ask(model, '中'.repeat(2000))).rejects.toThrow('窗口');
  });
});

async function read(rows: (string | number)[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), '合成');
  return recognize(
    XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
  );
}
const op = {
  action: 'region',
  sheet: '合成',
  digest: '',
  updatedAt: '',
  header: 1,
  start: 2,
  target: 'leases',
} as const;
describe('受约束的原表读取方案', () => {
  it('恢复公寓和房间列表，接受前保留区域风险', async () => {
    for (const [headers, values, target] of [
      [
        ['公寓名称', '公寓地址', '房东姓名', '房东手机号'],
        ['合成甲', '东街', '房东甲', '13900000000'],
        'apartments',
      ],
      [
        ['房间号', '当前房态', '卧室数', '卫生间数'],
        ['001', '空置', 2, 1],
        'rooms',
      ],
    ] as const) {
      const smart = await read([[...headers], [...values]]);
      const region = smart.sheets[0].regions[0];
      expect(region).toMatchObject({
        target,
        layout: 'row',
        needsApproval: true,
      });
      expect(decideReview(smart).rows[target]).toHaveLength(0);
      applyReview(smart, { ...op, action: 'acceptPlan', range: region.range });
      expect(decideReview(smart).rows[target]).toHaveLength(1);
    }
  });
  it('正式租户别名形成租约上下文，独立提示异常月租', async () => {
    const smart = await read([
      ['房号', '租户姓名', '月租', '房租押金'],
      ...[1, 2, 3, 4, 5].map((i) => [
        '00' + i,
        '张三',
        i === 5 ? 120000 : 1200,
        1200,
      ]),
    ]);
    const result = decideReview(smart);
    expect(result.rows.leases[0]).toMatchObject({
      tenantName: '张三',
      rentAmount: 1200,
    });
    expect(smart.sheets[0].regions[0].records[4].fields[2].code).toBe(
      'outlier',
    );
  });
  it('交叉表每笔金额保留单独来源、共享房号，未确认金额不得自动迁入', async () => {
    const smart = await read([
      ['房号', '2026年1月应收', '2026年2月应收'],
      ['001', 100, 200],
      ['002', 300, 400],
    ]);
    smart.sheets[0].regions = [];
    applyReview(smart, {
      ...op,
      target: 'openingBills',
      layout: 'unpivot',
      nextRange: 'A1:C3',
    });
    const result = decideReview(smart);
    const recs = smart.sheets[0].regions[0].records;
    expect(recs.map((r) => r.periodHint)).toEqual([
      '2026-01-01',
      '2026-02-01',
      '2026-01-01',
      '2026-02-01',
    ]);
    expect(recs.map((r) => r.fields[1].ref)).toEqual(['B2', 'C2', 'B3', 'C3']);
    expect(result.rows.openingBills!.map((b) => b.roomNo)).toEqual([
      '001',
      '001',
      '002',
      '002',
    ]);
    expect(result.issues).toHaveLength(4);
  });
  it('重复卡片分组不复用同一值格', async () => {
    const smart = await read([
      ['房号', '001', '租客姓名', '甲'],
      ['租金', 1200, '押金', 1200],
      [],
      ['房号', '002', '租客姓名', '乙'],
      ['租金', 2000, '押金', 2000],
    ]);
    smart.sheets[0].regions = [];
    applyReview(smart, { ...op, layout: 'repeat', nextRange: 'A1:D5' });
    const records = smart.sheets[0].regions[0].records;
    expect(records).toHaveLength(2);
    expect(records[1].fields.map((f) => f.ref)).toEqual([
      'B4',
      'D4',
      'B5',
      'D5',
    ]);
  });
  it('合表只共享房号，将房间属性和租约金额分开', async () => {
    const smart = await read([
      ['房号', '卧室数', '租客姓名', '月租'],
      ['001', 2, '甲', 1200],
    ]);
    smart.sheets[0].regions = [];
    applyReview(smart, { ...op, layout: 'combined', nextRange: 'A1:D2' });
    const region = smart.sheets[0].regions[0];
    expect(() =>
      recommend(
        region,
        {
          target: 'leases',
          layout: 'combined',
          mapping: [{ ref: 'B1', key: 'notAllowed' }],
        },
        '大模型',
      ),
    ).toThrow();
    for (const [label, field] of [
      ['A1', 'roomNo'],
      ['C1', 'tenantName'],
      ['D1', 'rentAmount'],
    ])
      applyReview(smart, {
        ...op,
        action: 'field',
        range: region.range,
        record: region.records[0].id,
        label,
        field,
      });
    const { rows, issues } = decideReview(smart);
    expect(issues).toEqual([]);
    expect(rows.rooms).toEqual([
      { rowNumber: 2, roomNo: '001', bedroomCount: 2 },
    ]);
    expect(rows.leases).toEqual([
      { rowNumber: 2, roomNo: '001', tenantName: '甲', rentAmount: 1200 },
    ]);
  });
});

it('相似模板按唯一列标识重新定位，重名或并列时放弃', () => {
  const t = {
    operator: 'test',
    signature: 'hash',
    headers: { A1: 'a', B1: 'b', C1: 'c', D1: 'd' },
    mapping: [{ ref: 'A1', key: 'tenantName' }],
  };
  const moved = { A1: 'b', B1: 'a', C1: 'c', D1: 'd', E1: 'e' };
  expect(nearby(moved, [t])).toEqual([{ ref: 'B1', key: 'tenantName' }]);
  expect(nearby(moved, [t, t])).toBeUndefined();
  expect(nearby({ ...moved, E1: 'a' }, [t])).toBeUndefined();
});

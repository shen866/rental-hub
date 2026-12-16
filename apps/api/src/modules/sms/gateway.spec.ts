import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { request } from 'node:https';
jest.mock('node:https', () => ({
  ...jest.requireActual<typeof import('node:https')>('node:https'),
  request: jest.fn(),
}));
import { deliver, smsRequest, spug } from './gateway';
const base = {
  ...spug,
  provider: 'custom',
  enabled: true,
  url: 'https://sms.example.com/send',
  header: 'Bearer',
  params:
    '{"mobile":"{phone}","otp":"{code}","text":"{minutes}分钟","sign":"A&B"}',
};
const build = (overrides: Partial<typeof base>) =>
  smsRequest({ ...base, ...overrides }, 'key', '13800000000', '001234');
it('支持 JSON、表单和 URL 编码并保留验证码前导零', () => {
  const json = build({ method: 'JSON' });
  expect(json.headers.authorization).toBe('Bearer key');
  const values = {
    mobile: '13800000000',
    otp: '001234',
    text: '10分钟',
    sign: 'A&B',
  };
  expect(JSON.parse(json.body!)).toEqual(values);
  expect(
    Object.fromEntries(new URLSearchParams(build({ method: 'FORM' }).body)),
  ).toEqual(values);
  expect(Object.fromEntries(build({}).url.searchParams)).toEqual(values);
  expect(build({ url: base.url + '/{secret}' }).url.pathname).toBe('/send/key');
});
it.each([
  'http://example.com',
  'https://127.1',
  'https://169.254.169.254',
  'https://user@sms.example.com',
  'https://sms.example.com?token=1',
  'https://{secret}.example.com',
])('拒绝非公网或带凭证地址 %s', (url) => {
  expect(() => build({ url })).toThrow();
});
it('拒绝缺失动态参数或覆盖传输头', () => {
  expect(() => build({ params: '{"code":"{code}"}' })).toThrow();
  expect(() => build({ header: 'Host' })).toThrow();
});

it('自定义服务要求 HTTP 成功且嵌套字段一致，不向用户透传拒绝信息', async () => {
  const options = {
    ...base,
    method: 'JSON',
    successPath: 'result.ok',
    successValue: 'true',
  };
  const mock = jest.mocked(request);
  for (const [statusCode, ok] of [
    [200, true],
    [200, false],
    [403, true],
  ] as const) {
    const res = Object.assign(
      Readable.from([
        Buffer.from(JSON.stringify({ result: { ok }, message: 'private' })),
      ]),
      { statusCode },
    );
    const req = Object.assign(new EventEmitter(), { end: jest.fn() });
    mock.mockImplementationOnce(((
      _url: URL,
      _options: unknown,
      respond: (res: Readable) => void,
    ) => {
      queueMicrotask(() => respond(res));
      return req;
    }) as unknown as typeof request);
    const sent = deliver(options, 'key', '13800000000', '123456');
    if (statusCode === 200 && ok) await expect(sent).resolves.toBeUndefined();
    else await expect(sent).rejects.toThrow('短信发送失败');
    expect(req.end).toHaveBeenCalledWith(
      expect.stringContaining('"otp":"123456"'),
    );
  }
});

import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import * as ip from 'ipaddr.js';
import type { SmsOptionsDto } from './dto/sms-settings.dto';

export const spug = {
  provider: 'spug',
  url: 'https://push.spug.cc/sms/{secret}',
  method: 'GET',
  params: '{"to":"{phone}","code":"{code}","number":"{minutes}"}',
  header: '',
  successPath: 'code',
  successValue: '200',
};
export const validMinutes = 10;
const invalid = (message: string): never => {
  throw new BadRequestException(message);
};
const publicAddress = (address: string) =>
  ip.process(address).range() === 'unicast';

/** 地址只能包含静态域名和路径，变量仅可作为路径段传入。 */
function endpoint(url: string, secret: string) {
  if (
    !/^https:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/[^?#\\\s]*)?$/.test(url) ||
    /[{}]/.test(url.replaceAll('/{secret}', '')) ||
    !URL.canParse(url)
  )
    return invalid('请填写公网 HTTPS 地址，查询参数放在参数映射中');
  const target = new URL(
    url.replaceAll('{secret}', encodeURIComponent(secret)),
  );
  const host = target.hostname;
  if (
    host === 'localhost' ||
    !host.includes('.') ||
    (ip.isValid(host) && !publicAddress(host))
  )
    return invalid('请使用公网 HTTPS 接口');
  return target;
}

/** 字段值仅执行一次占位符替换，凭证和验证码不参与 JSON 解析。 */
function parameters(o: SmsOptionsDto, values: Record<string, string>) {
  try {
    const data: unknown = JSON.parse(o.params);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    const used = new Set<string>();
    const pairs = Object.entries(data).map(([key, value]) => {
      if (
        !/^[\w.-]+$/.test(key) ||
        typeof value !== 'string' ||
        /[{}]/.test(value.replace(/\{(phone|code|minutes|secret)\}/g, ''))
      )
        throw Error();
      return [
        key,
        value.replace(/\{(\w+)\}/g, (_, name: string) => {
          used.add(name);
          return values[name];
        }),
      ] as const;
    });
    if (!used.has('phone') || !used.has('code')) throw Error();
    return Object.fromEntries(pairs);
  } catch {
    return invalid(
      '参数须为 JSON 对象，值为字符串，包含 {phone} 和 {code}，可使用 {minutes} 与 {secret}',
    );
  }
}

/** 保存与发送共用校验，拒绝覆盖连接、代理及请求边界相关的头。 */
export function smsRequest(
  o: SmsOptionsDto,
  secret: string,
  phone: string,
  code: string,
) {
  const url = endpoint(o.url, secret);
  const header = o.header.toLowerCase();
  if (
    header &&
    /^(host|connection|content-.*|transfer-encoding|proxy-.*|upgrade|expect|trailer|te|cookie|forwarded|x-forwarded-.*|constructor|prototype|user-agent|location|origin|referer)$/i.test(
      header,
    )
  )
    return invalid('请检查密钥请求头');
  const fields = parameters(o, {
    phone,
    code,
    minutes: String(validMinutes),
    secret,
  });
  const needsSecret =
    !!header || o.url.includes('{secret}') || o.params.includes('{secret}');
  if (needsSecret && !secret)
    return invalid(o.provider === 'spug' ? '请填写模板编码' : '请填写接口凭证');
  if (o.provider === 'spug' && !/^[\w-]+$/.test(secret))
    return invalid('请检查模板编码');
  const headers: Record<string, string> = {};
  if (header === 'bearer') headers.authorization = 'Bearer ' + secret;
  else if (header) headers[header] = secret;
  let body: string | undefined;
  if (o.method === 'GET') url.search = new URLSearchParams(fields).toString();
  else {
    const json = o.method === 'JSON';
    headers['content-type'] = json
      ? 'application/json'
      : 'application/x-www-form-urlencoded';
    body = json
      ? JSON.stringify(fields)
      : new URLSearchParams(fields).toString();
  }
  return { url, headers, body, needsSecret };
}

/** 自定义接口固定到校验后的公网地址，禁用连接复用和重定向，限制读取量。 */
function customRequest(
  { url, body, headers }: ReturnType<typeof smsRequest>,
  signal: AbortSignal,
) {
  return new Promise<unknown>((resolve, reject) => {
    const req = request(
      url,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        signal,
        agent: false,
        ...{ autoSelectFamily: false },
        lookup: (host, _options, cb) => {
          void lookup(host)
            .then(({ address, family }) => {
              if (!publicAddress(address)) throw Error();
              cb(null, address, family);
            })
            .catch(() => cb(new Error('DNS'), '', 4));
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('error', reject);
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.destroy();
          reject(new Error());
          return;
        }
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 65536) res.destroy(new Error());
          else chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString()));
          } catch {
            reject(new Error());
          }
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

/** 仅在 HTTP 状态与业务字段均成功时接受，供应商响应不写入日志。 */
export async function deliver(
  o: SmsOptionsDto,
  secret: string,
  phone: string,
  code: string,
) {
  const input = smsRequest(o, secret, phone, code);
  const signal = AbortSignal.timeout(5000);
  try {
    let result: unknown;
    if (o.provider === 'spug') {
      const response = await fetch(input.url, {
        method: 'GET',
        redirect: 'error',
        signal,
      });
      if (!response.ok) throw Error();
      result = await response.json();
    } else result = await customRequest(input, signal);
    for (const key of o.successPath.split('.')) {
      if (!result || typeof result !== 'object' || !Object.hasOwn(result, key))
        throw Error();
      result = (result as Record<string, unknown>)[key];
    }
    if (
      ['string', 'number', 'boolean'].includes(typeof result) &&
      String(result) === o.successValue
    )
      return;
  } catch {
    /* 不返回包含手机号、验证码和密钥的原始错误。 */
  }
  throw new ServiceUnavailableException(
    '短信发送失败，请检查接口配置或稍后重试',
  );
}

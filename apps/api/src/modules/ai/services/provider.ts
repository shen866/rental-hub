import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { request as https } from 'node:https';
import { request as http } from 'node:http';
import * as ip from 'ipaddr.js';
import { z } from 'zod';
import type { CatalogModelDto, ModelOptionsDto } from '../dto/import-model.dto';

export type Provider = ModelOptionsDto & { apiKey: string };
const invalid = () =>
  new BadRequestException(
    '请填写完整的公网 HTTPS 接口地址，不含凭证、查询参数或片段。内网服务须在服务端指定地址',
  );
/** 私有推理服务仅允许部署者显式配置的固定端点，不能通过管理页面扩展。 */
export function endpoint(o: ModelOptionsDto) {
  let url: URL;
  try {
    url = new URL(o.url.replace('{model}', encodeURIComponent(o.model)));
  } catch {
    throw invalid();
  }
  const trusted = url.href === process.env.IMPORT_LLM_PRIVATE_ENDPOINT;
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(url.protocol === 'https:' || (trusted && url.protocol === 'http:'))
  )
    throw invalid();
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    !trusted &&
    (host === 'localhost' ||
      (ip.isValid(host) && ip.process(host).range() !== 'unicast'))
  )
    throw invalid();
  return { url, host, trusted };
}

/**
 * 自定义 JSON 协议只替换完整的字符串值，不执行代码，也不把密钥放入请求体。
 * 验证和调用复用同一转换，防止保存无法执行的模板。
 */
export function customBody(o: ModelOptionsDto, prompt: string) {
  const header = o.keyHeader?.toLowerCase();
  if (
    !header ||
    !o.responsePath ||
    !o.requestTemplate ||
    /^(host|connection|content-.*|transfer-encoding|proxy-.*|upgrade|expect|trailer|te|cookie|forwarded|x-forwarded-.*|constructor|prototype|user-agent|location|origin|referer)$/i.test(
      header,
    )
  )
    throw new BadRequestException('请检查密钥请求头、请求模板和响应路径');
  try {
    let prompts = 0;
    const body: unknown = JSON.parse(
      o.requestTemplate,
      (key, value: unknown): unknown => {
        if (
          /^(?:__proto__|constructor|prototype|api[-_]?key|authorization|access[-_]?token|password|secret)$/i.test(
            key,
          )
        )
          throw Error();
        if (value === '{{prompt}}') {
          prompts++;
          return prompt;
        }
        if (value === '{{model}}') return o.model;
        if (value === '{{maxTokens}}') return o.maxOutputTokens;
        return value;
      },
    );
    if (
      prompts !== 1 ||
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    )
      throw Error();
    return body;
  } catch {
    throw new BadRequestException(
      '请求体须为 JSON 对象，包含一个独立的 "{{prompt}}" 值，不能包含密钥字段',
    );
  }
}

/** 只访问响应自身的属性。允许服务直接返回计划对象或 JSON 文本。 */
function customAnswer(raw: unknown, path: string) {
  let node = raw;
  if (path !== '$')
    for (const key of path.split('.')) {
      if (!node || typeof node !== 'object' || !Object.hasOwn(node, key))
        throw Error('path');
      node = (node as Record<string, unknown>)[key];
    }
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object') return JSON.stringify(node);
  throw Error('response');
}

/** 生成非流式协议的请求，不向供应商传递配置对象。 */
export function payload(o: Provider, prompt: string) {
  const { model, apiKey, format, maxOutputTokens: limit } = o;
  const messages = [{ role: 'user', content: prompt }];
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (format === 'custom') {
    const body = customBody(o, prompt);
    if (apiKey) {
      const header = o.keyHeader!.toLowerCase();
      if (header === 'bearer') headers.authorization = 'Bearer ' + apiKey;
      else headers[header] = apiKey;
    }
    return { headers, body };
  }
  if (format === 'gemini') {
    if (apiKey) headers['x-goog-api-key'] = apiKey;
    return {
      headers,
      body: {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: limit,
          responseMimeType: 'application/json',
        },
      },
    };
  }
  if (format === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01';
    if (apiKey) headers['x-api-key'] = apiKey;
    return { headers, body: { model, messages, max_tokens: limit } };
  }
  if (format === 'chat' && new URL(o.url).hostname === 'api.xiaomimimo.com') {
    if (apiKey) headers['api-key'] = apiKey;
    return { headers, body: { model, messages, max_tokens: limit } };
  }
  if (apiKey) headers.authorization = 'Bearer ' + apiKey;
  if (
    format === 'chat' &&
    new URL(o.url).hostname === 'api.minimax.cn' &&
    model === 'MiniMax-M3.1-Flash'
  )
    return {
      headers,
      body: {
        model,
        messages,
        max_tokens: limit,
        reasoning_split: true,
        reasoning_effort: 'low',
      },
    };
  return {
    headers,
    body:
      format === 'responses'
        ? { model, input: prompt, max_output_tokens: limit }
        : { model, messages, max_tokens: limit },
  };
}

const parts = z.array(z.object({ text: z.string().optional() }));
/** 只读取模型的文本输出，忽略工具调用及推理字段。 */
export function answer(format: Provider['format'], raw: unknown, path = '$') {
  if (format === 'custom') return customAnswer(raw, path);
  if (format === 'chat')
    return z
      .object({
        choices: z.array(
          z.object({ message: z.object({ content: z.string() }) }),
        ),
      })
      .parse(raw).choices[0].message.content;
  if (format === 'anthropic')
    return z
      .object({ content: parts })
      .parse(raw)
      .content.map((p) => p.text)
      .join('');
  if (format === 'gemini')
    return z
      .object({
        candidates: z.array(z.object({ content: z.object({ parts }) })),
      })
      .parse(raw)
      .candidates[0].content.parts.map((p) => p.text)
      .join('');
  return z
    .object({
      output: z.array(
        z.object({ type: z.string(), content: parts.optional() }),
      ),
    })
    .parse(raw)
    .output.filter((i) => i.type === 'message')
    .flatMap((i) => i.content ?? [])
    .map((p) => p.text)
    .join('');
}

// 透明代理可能返回 RFC 2544 测试网段。例外限定到固定 HTTPS 路径，仍校验域名证书且不跟随重定向。
const catalogs = new Map([
  [
    'https://api.deepseek.com/chat/completions',
    'https://api.deepseek.com/models',
  ],
  ['https://api.openai.com/v1/responses', 'https://api.openai.com/v1/models'],
  [
    'https://api.minimax.cn/v1/chat/completions',
    'https://api.minimax.cn/v1/models',
  ],
  [
    'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    'https://open.bigmodel.cn/api/paas/v4/models',
  ],
  [
    'https://api.xiaomimimo.com/v1/chat/completions',
    'https://api.xiaomimimo.com/v1/models',
  ],
]);
export function supportsCatalog(url: string, format: string) {
  return (
    catalogs.has(url) &&
    (url === 'https://api.openai.com/v1/responses' ? 'responses' : 'chat') ===
      format
  );
}
const proxyEndpoints = new Set([...catalogs.keys(), ...catalogs.values()]);
const proxyRange = ip.IPv4.parseCIDR('198.18.0.0/15');

export function allowedModelAddress(url: URL, address: string) {
  const parsed = ip.process(address);
  return (
    parsed.range() === 'unicast' ||
    (proxyEndpoints.has(url.href) &&
      parsed instanceof ip.IPv4 &&
      parsed.match(proxyRange))
  );
}

const statusHints: Record<number, string> = {
  400: '请检查模型 ID 和请求参数',
  401: '鉴权失败，请检查 API Key 是否有效',
  402: '请检查账户余额和可用额度',
  403: '请检查密钥的模型访问权限',
  404: '请检查接口地址和模型 ID',
  422: '请检查接口格式和请求参数',
  429: '请求受限，请检查额度或稍后重试',
};

export class ModelTimeoutException extends BadRequestException {
  constructor() {
    super('模型连接超时，请检查网络或增加等待时间');
  }
}

/** 校验并固定本次连接地址，不跟随重定向。请求与响应均有资源上限。 */
export async function ask(o: Provider, prompt: string): Promise<unknown> {
  if (Buffer.byteLength(prompt) + o.maxOutputTokens + 256 > o.contextWindow)
    throw new BadRequestException('上下文窗口不足');
  const { url, trusted } = endpoint(o);
  const { headers, body } = payload(o, prompt);
  if (
    o.format === 'custom' &&
    Buffer.byteLength(JSON.stringify(body)) + o.maxOutputTokens + 256 >
      o.contextWindow
  )
    throw new BadRequestException('上下文窗口不足');
  const result = await requestModel(
    url,
    headers,
    trusted,
    o.timeoutSeconds,
    JSON.stringify(body),
  );
  return JSON.parse(
    answer(o.format, JSON.parse(result), o.responsePath)
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/gi, ''),
  ) as unknown;
}

function tokenCount(raw: unknown, min: number, max: number) {
  const value =
    typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : undefined;
}

/** 模型标识和手动输入共用相同的字符范围，忽略非模型项和重复值。 */
export function catalogModels(raw: unknown) {
  const result = z.object({ data: z.array(z.unknown()) }).safeParse(raw);
  if (!result.success)
    throw new BadRequestException('厂商未返回可识别的模型目录');
  const models = new Map<string, CatalogModelDto>();
  for (const entry of result.data.data) {
    const parsed = z.record(z.string(), z.unknown()).safeParse(entry);
    if (!parsed.success) continue;
    const model = parsed.data;
    const id = model.id;
    if (typeof id !== 'string' || !/^[\w.:/-]{1,160}$/.test(id)) continue;
    const previous = models.get(id);
    models.set(id, {
      id,
      contextWindow:
        previous?.contextWindow ??
        tokenCount(
          model.context_window ??
            model.context_length ??
            model.contextWindow ??
            model.max_context_length,
          2048,
          4000000,
        ),
      maxOutputTokens:
        previous?.maxOutputTokens ??
        tokenCount(
          model.max_output_tokens ??
            model.max_completion_tokens ??
            model.maxOutputTokens ??
            model.max_tokens,
          128,
          3998976,
        ),
    });
  }
  return [...models.values()];
}

/** 目录只能通过固定的官方地址获取，不使用客户端传入的路径或请求头。 */
export async function fetchCatalog(endpointUrl: string, apiKey: string) {
  const target = catalogs.get(endpointUrl);
  if (!target) throw new BadRequestException('仅支持预设厂商的模型目录');
  const url = new URL(target);
  const headers: Record<string, string> =
    url.hostname === 'api.xiaomimimo.com'
      ? { 'api-key': apiKey }
      : { authorization: 'Bearer ' + apiKey };
  try {
    const result = await requestModel(url, headers, false, 10);
    return catalogModels(JSON.parse(result));
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException('无法读取厂商模型目录');
  }
}

/** 固定 DNS 解析结果，不跟随重定向。无请求体时仅读取模型目录。 */
function requestModel(
  url: URL,
  headers: Record<string, string>,
  trusted: boolean,
  timeoutSeconds: number,
  body?: string,
) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const signal = AbortSignal.timeout(timeoutSeconds * 1000);
  return new Promise<string>((resolve, reject) => {
    const send = url.protocol === 'https:' ? https : http;
    const req = send(
      url,
      {
        method: body === undefined ? 'GET' : 'POST',
        agent: false,
        headers,
        signal,
        ...{ autoSelectFamily: false },
        lookup: (_name, _options, cb) => {
          void lookup(host)
            .then(({ address, family }) => {
              if (!trusted && !allowedModelAddress(url, address)) {
                cb(
                  new BadRequestException(
                    '模型域名解析到受限地址，请检查服务器 DNS 或代理设置',
                  ),
                  '',
                  4,
                );
                return;
              }
              cb(null, address, family);
            })
            .catch(() =>
              cb(
                new BadRequestException(
                  '无法解析模型域名，请检查地址和服务器 DNS',
                ),
                '',
                4,
              ),
            );
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          const status = res.statusCode ?? 0;
          reject(
            new BadRequestException(
              `模型接口返回 HTTP ${status}，${statusHints[status] ?? '请检查服务状态或稍后重试'}`,
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 512 * 1024) {
            res.destroy(new Error('limit'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => resolve(Buffer.concat(chunks).toString()));
      },
    );
    req.on('error', (error) =>
      reject(
        error instanceof BadRequestException
          ? error
          : signal.aborted
            ? new ModelTimeoutException()
            : new BadRequestException(
                '无法连接模型服务，请检查服务器网络、代理或 TLS 证书',
              ),
      ),
    );
    req.end(body);
  });
}

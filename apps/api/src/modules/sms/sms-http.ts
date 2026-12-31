import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import * as ip from 'ipaddr.js';
export const publicAddress = (address: string) =>
  ip.process(address).range() === 'unicast';

/** 短信接口固定到校验后的公网地址，禁用连接复用和重定向，限制读取量。 */
export function sendRequest(
  {
    url,
    body,
    headers,
  }: { url: URL; headers: Record<string, string>; body?: string },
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

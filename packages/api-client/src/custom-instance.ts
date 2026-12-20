/**
 * orval 自定义 fetch mutator：注入鉴权请求头，并解包后端统一响应 { data: ... }。
 * orval v8 的 react-query client 默认使用 fetch httpClient，生成代码以
 * customInstance<T>(url, options) 形式调用，返回值需符合 orval fetch client 的
 * { data, status, headers } 约定。
 */
/**
 * 部署基路径（Vite 注入的 BASE_URL，如 /rental-hub/）。
 * 生成代码里的请求是 /api/v1/... 这种根路径，宿主机把应用挂在子路径时需补上前缀。
 */
const env = (
  import.meta as ImportMeta & {
    env?: { BASE_URL?: string; VITE_API_BASE_PATH?: string };
  }
).env;
const BASE_URL = env?.VITE_API_BASE_PATH ?? env?.BASE_URL ?? '/';
const BASE_PATH = BASE_URL.replace(/\/$/, '');
export const withBase = (url: string) =>
  url.startsWith('/') ? `${BASE_PATH}${url}` : url;

let operating:
  { token: string; epoch: string; membershipId: string } | undefined;
export function bindBusiness(session?: typeof operating) {
  operating = session;
}
let accountGeneration = 0;
let pageToken: string | null | undefined;
export function bindAccount(token: string | null) {
  operating = undefined;
  accountGeneration++;
  pageToken = token;
}

/** 发送和消费异步结果时均校验页面绑定，旧标签不能借用新账号。 */
function captureSession(checkApartment: boolean) {
  const token = localStorage.getItem('token');
  const epoch = localStorage.getItem('apartmentEpoch');
  const current = operating;
  function assertCurrent() {
    if (
      (pageToken !== undefined && pageToken !== token) ||
      token !== localStorage.getItem('token') ||
      (checkApartment &&
        (epoch !== localStorage.getItem('apartmentEpoch') ||
          current !== operating ||
          (current && current.epoch !== epoch)))
    )
      throw new ApiError(409, '会话已切换，请刷新', null);
  }
  assertCurrent();
  return { token, assertCurrent };
}

type Target = {
  apartmentId: string;
  token: string;
  membershipId: string;
  accessVersion: number;
  memberVersion: number;
};
const binding = Symbol('operating-scope');
type BoundOptions = RequestInit & {
  [binding]?: { assertCurrent: () => void; target?: Target; receipt?: string };
};

/** 绑定保存在请求选项上，orval 展开时保留，发送前剥离。凭证不写入缓存键或持久化存储。 */
export function scopeBinding(active: () => boolean) {
  const session = captureSession(false);
  const generation = accountGeneration;
  if (!session.token) throw new ApiError(401, '请先登录', null);
  function assertCurrent() {
    session.assertCurrent();
    if (!active() || generation !== accountGeneration)
      throw new ApiError(409, '经营范围已切换，请刷新', null);
  }
  function request(target?: Target, receipt?: string): RequestInit {
    assertCurrent();
    const options: BoundOptions = {
      [binding]: { assertCurrent, target, receipt },
    };
    return options;
  }
  return { assertCurrent, request };
}

/** 下载或解码完成前发生切换时，丢弃旧会话文件。 */
export async function readAuthenticatedFile<T>(
  url: string,
  read: (file: Blob) => Promise<T>,
  signal?: AbortSignal,
  options: RequestInit = {},
) {
  const bound = (options as BoundOptions)[binding];
  const { token, assertCurrent: check } = captureSession(!bound);
  const assertCurrent = bound?.assertCurrent ?? check;
  assertCurrent();
  const business = bound ? bound.target : operating;
  if (!token || !business) throw new ApiError(401, '请先进入公寓', null);
  const response = await fetch(withBase(url), {
    signal,
    headers: {
      Authorization: 'Bearer ' + business.token,
      ...targetHeaders(bound?.target),
    },
  });
  assertCurrent();
  if (response.status === 403)
    window.dispatchEvent(new Event('apartment-forbidden'));
  if (response.status === 401)
    window.dispatchEvent(new Event('apartment-expired'));
  if (!response.ok) throw new ApiError(response.status, '文件加载失败', null);
  const file = await response.blob();
  assertCurrent();
  const result = await read(file);
  assertCurrent();
  signal?.throwIfAborted();
  return result;
}

const activeReceipts = new Set<string>();

/** 网络断开、标签切换或刷新后，先回原公寓核对流水，避免以新请求号重复付款。 */
function markPayment(membershipId: string, receipt?: string) {
  const prefix = 'pending:' + membershipId + ':';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix) && activeReceipts.has(key))
      throw new ApiError(409, '正在核对收付款结果，请稍候', null);
    if (
      key?.startsWith(prefix) &&
      receipt &&
      localStorage.getItem(key) === receipt
    ) {
      activeReceipts.add(key);
      return { key, replay: true };
    }
    if (key?.startsWith(prefix))
      throw new ApiError(
        409,
        receipt
          ? '上笔收付结果未知，请刷新后核对原交易'
          : '上笔收付款结果未知，请前往「管理」的「收支流水」核对后重新进入公寓',
        null,
      );
  }
  const key = prefix + crypto.randomUUID();
  localStorage.setItem(key, receipt ?? new Date().toISOString());
  activeReceipts.add(key);
  return { key, replay: false };
}

/** 手工支出默认同步付款，只有显式待付的制单可以跳过资金核对。 */
function needsPaymentCheck(url: string, body: RequestInit['body']) {
  const path = url.split('?')[0];
  if (
    /\/work-orders\/[^/]+\/transfer$|\/transfer\/preview$|\/bookings\/[^/]+\/close$/.test(
      path,
    )
  )
    return false;
  if (path === '/api/v1/staff/expenses/manual') {
    if (typeof body !== 'string') return true;
    try {
      const input: unknown = JSON.parse(body);
      return !(
        input &&
        typeof input === 'object' &&
        'paid' in input &&
        input.paid === false
      );
    } catch {
      return true;
    }
  }
  return (
    /\/(payments|refunds|disbursements|pay|settle|reverse|collect|transfer|terminate|checkout|bookings)(\/|$)/.test(
      path,
    ) || /^\/api\/v1\/staff\/expenses\/[^/]+\/recover$/.test(path)
  );
}

function targetHeaders(target?: Target) {
  if (!target) return {};
  return {
    'X-Target-Apartment-Id': target.apartmentId,
    'X-Target-Authorization': [
      target.membershipId,
      target.memberVersion,
      target.accessVersion,
    ].join('/'),
  };
}

/** 账号请求和单公寓业务请求分开绑定，显式绑定失败时禁止回退到旧版的全局公寓。 */
export const customInstance = async <T>(
  url: string,
  options: RequestInit = {},
): Promise<T> => {
  const apartment =
    url.startsWith('/api/v1/staff/') &&
    !url.startsWith('/api/v1/staff/auth/') &&
    !url.startsWith('/api/v1/staff/imports/model');
  const { [binding]: bound, ...init } = options as BoundOptions;
  if (bound && apartment !== Boolean(bound.target))
    throw new ApiError(403, '请求与会话范围不一致', null);
  const business = apartment ? (bound ? bound.target : operating) : undefined;
  const { token, assertCurrent: check } = captureSession(
    !bound && (apartment || url.endsWith('/auth/apartment-session')),
  );
  const assertCurrent = bound?.assertCurrent ?? check;
  assertCurrent();
  const headers = new Headers(options.headers);
  const expectedEpoch = headers.get('X-Apartment-Epoch');
  headers.delete('X-Apartment-Epoch');
  for (const [key, value] of Object.entries(targetHeaders(bound?.target)))
    headers.set(key, value);
  if (
    apartment &&
    (!business ||
      !token ||
      (expectedEpoch &&
        (!('epoch' in business) || expectedEpoch !== business.epoch)))
  )
    throw new ApiError(401, '公寓已切换，请刷新', null);
  const credential = apartment ? business?.token : token;
  if (credential) headers.set('Authorization', 'Bearer ' + credential);

  const writing =
    apartment &&
    !['GET', 'HEAD'].includes(options.method?.toUpperCase() ?? 'GET');
  const receipt =
    writing &&
    business &&
    (bound?.receipt || needsPaymentCheck(url, options.body))
      ? markPayment(business.membershipId, bound?.receipt)
      : undefined;

  let response: Response;
  try {
    response = await fetch(withBase(url), { ...init, headers });
  } catch (error) {
    if (receipt) activeReceipts.delete(receipt.key);
    assertCurrent();
    if (writing) window.dispatchEvent(new Event('apartment-write-uncertain'));
    throw error;
  }
  const body = await parseBody(response);
  if (receipt) activeReceipts.delete(receipt.key);
  assertCurrent();
  if (
    writing &&
    (response.status >= 500 ||
      (response.ok && response.status !== 204 && body === undefined))
  ) {
    window.dispatchEvent(new Event('apartment-write-uncertain'));
    throw new ApiError(response.status, '提交结果未知，请先核对公寓数据', body);
  }
  if (receipt && (response.ok || !receipt.replay))
    localStorage.removeItem(receipt.key);
  if (!response.ok) {
    if (apartment && response.status === 403)
      window.dispatchEvent(new Event('apartment-forbidden'));
    const accountInvalid =
      body &&
      typeof body === 'object' &&
      'code' in body &&
      body.code === 'ACCOUNT_SESSION_INVALID';
    if (apartment && response.status === 401 && !accountInvalid) {
      window.dispatchEvent(new Event('apartment-expired'));
      throw new ApiError(401, extractMessage(body), body);
    }
    if (
      response.status === 401 &&
      token === localStorage.getItem('token') &&
      (accountInvalid ||
        !url.includes('/api/v1/staff/auth/') ||
        url.endsWith('/auth/profile'))
    ) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      const loginPath = `${(env?.BASE_URL ?? '/').replace(/\/$/, '')}/login`;
      if (window.location.pathname !== loginPath) {
        window.location.href = loginPath;
      }
    }
    throw new ApiError(response.status, extractMessage(body), body);
  }

  return {
    data: unwrap(body),
    status: response.status,
    headers: response.headers,
  } as T;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** 后端错误响应的完整 body，部分错误（如拿房合同终止被阻塞）会在 extra 字段携带明细 */
    public readonly body: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function extractMessage(body: unknown): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = body.message;
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      return message.join('；');
    }
  }
  return '请求失败，请稍后重试';
}

function unwrap(body: unknown): unknown {
  if (body && typeof body === 'object' && 'data' in body) {
    return body.data;
  }
  return body;
}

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

export const customInstance = async <T>(
  url: string,
  options: RequestInit = {},
): Promise<T> => {
  const token = localStorage.getItem('token');

  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(withBase(url), { ...options, headers });
  const body = await parseBody(response);

  if (!response.ok) {
    if (
      response.status === 401 &&
      token === localStorage.getItem('token') &&
      (!url.includes('/api/v1/staff/auth/') || url.endsWith('/auth/profile'))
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

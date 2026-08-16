/**
 * orval 自定义 fetch mutator：注入鉴权 / 组织请求头，并解包后端统一响应 { data: ... }。
 * orval v8 的 react-query client 默认使用 fetch httpClient，生成代码以
 * customInstance<T>(url, options) 形式调用。
 */
export const customInstance = async <T>(
  url: string,
  options: RequestInit = {},
): Promise<T> => {
  const token = localStorage.getItem('token');
  const orgId = localStorage.getItem('orgId');

  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (orgId) {
    headers.set('x-organization-id', orgId);
  }

  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    throw new Error(`请求失败：HTTP ${response.status}`);
  }

  const body = (await response.json()) as unknown;
  return unwrap<T>(body);
};

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

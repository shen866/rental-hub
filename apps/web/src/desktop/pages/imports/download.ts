import { withBase } from '@rental-hub/api-client';
/** 从错误响应中提取可读消息 */
async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (body.message) {
      return Array.isArray(body.message)
        ? body.message.join('；')
        : body.message;
    }
  } catch {
    // 非 JSON 错误体，回退到状态文本
  }
  return response.statusText || `HTTP ${response.status}`;
}

/** 下载二进制文件（模板 / 失败明细） */
export async function downloadFile(
  url: string,
  filename: string,
): Promise<void> {
  const token = localStorage.getItem('token');
  const response = await fetch(withBase(url), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const detail = await extractErrorMessage(response);
    throw new Error(`下载失败：${detail}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // 延迟释放 object URL，避免浏览器尚未开始下载就被回收
  setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
}

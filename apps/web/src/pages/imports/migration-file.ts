import type { ChangeEvent } from 'react';
import { Toast } from 'antd-mobile';
import { withBase } from '@rental-hub/api-client';

/** 下载需要鉴权的迁入文件。 */
export async function downloadFile(url: string, filename: string) {
  const token = localStorage.getItem('token');
  const response = await fetch(withBase(url), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`下载失败：${await response.text()}`);
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
}

/** 取出本次选择的 Excel 并清空输入框，以便重选同一个文件。 */
export function readWorkbook(event: ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (
    !file.name.toLowerCase().endsWith('.xlsx') ||
    file.size > 5 * 1024 * 1024
  ) {
    Toast.show({ icon: 'fail', content: '请选择不超过 5 MB 的 .xlsx 文件' });
    return;
  }
  return file;
}

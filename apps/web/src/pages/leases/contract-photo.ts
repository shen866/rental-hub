import { getLeaseContractsControllerGetFileUrl } from '@rental-hub/api-client';

/** 将图片转为预览地址，供已上传照片及本地上传结果共用。 */
export function readPhoto(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('合同附件读取失败'));
    };
    reader.onerror = () => reject(new Error('合同附件读取失败'));
    reader.readAsDataURL(file);
  });
}

/** 文件端点返回二进制，沿用生成的地址并携带鉴权加载预览。 */
export async function loadContractPhoto(
  leaseId: string,
  contractId: string,
  signal: AbortSignal,
) {
  const env = import.meta.env as ImportMeta['env'] & {
    VITE_API_BASE_PATH?: string;
  };
  const base = (env.VITE_API_BASE_PATH ?? env.BASE_URL).replace(/\/$/, '');
  const token = localStorage.getItem('token');
  const response = await fetch(
    `${base}${getLeaseContractsControllerGetFileUrl(leaseId, contractId)}`,
    {
      signal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );
  if (!response.ok) throw new Error('合同附件加载失败');
  return readPhoto(await response.blob());
}

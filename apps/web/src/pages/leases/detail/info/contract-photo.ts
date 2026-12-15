import {
  readAuthenticatedFile,
  getLeaseContractsControllerGetFileUrl,
} from '@rental-hub/api-client';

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
  return readAuthenticatedFile(
    getLeaseContractsControllerGetFileUrl(leaseId, contractId),
    readPhoto,
    signal,
  );
}

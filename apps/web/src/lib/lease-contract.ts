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

/**
 * 拉取租约合同照片原图（Bearer 鉴权，无法直接用 <img src>），
 * 返回 object URL；调用方负责在卸载时 revoke。
 */
export async function fetchLeaseContractImage(
  leaseId: string,
  contractId: string,
): Promise<string> {
  const token = localStorage.getItem('token');
  const response = await fetch(
    `/api/v1/staff/leases/${leaseId}/contracts/${contractId}/file`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );
  if (!response.ok) {
    const detail = await extractErrorMessage(response);
    throw new Error(`加载照片失败：${detail}`);
  }
  return URL.createObjectURL(await response.blob());
}

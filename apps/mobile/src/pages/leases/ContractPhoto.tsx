import { Button, Image, Popup } from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  getLeaseContractsControllerGetFileUrl,
  type LeaseContractResponseDto,
} from '@rental-hub/api-client';
import { formatDateTime } from '../../lib/format';

function getApiPath(url: string) {
  const env = import.meta.env as ImportMeta['env'] & {
    VITE_API_BASE_PATH?: string;
  };
  const base = (env.VITE_API_BASE_PATH ?? env.BASE_URL).replace(/\/$/, '');
  return `${base}${url}`;
}

/** 鉴权加载租约合同照片，提供全屏预览与删除入口。 */
export default function ContractPhoto({
  leaseId,
  contract,
  canManage,
  onRemove,
  removing,
}: {
  leaseId: string;
  contract: LeaseContractResponseDto;
  canManage: boolean;
  onRemove: () => void;
  removing: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    const token = localStorage.getItem('token');
    fetch(
      getApiPath(getLeaseContractsControllerGetFileUrl(leaseId, contract.id)),
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return URL.createObjectURL(await response.blob());
      })
      .then((resolved) => {
        if (cancelled) {
          URL.revokeObjectURL(resolved);
          return;
        }
        objectUrl = resolved;
        setUrl(resolved);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [contract.id, leaseId]);

  return (
    <article className="record-row">
      {failed ? (
        <p className="empty-hint">合同照片加载失败</p>
      ) : (
        <Image
          src={url ?? undefined}
          alt={contract.originalName}
          fit="contain"
          style={{ width: '100%', maxHeight: 240, background: '#f5f5f5' }}
          onClick={() => setPreview(true)}
        />
      )}
      <div className="record-row-main">
        <span>{contract.originalName}</span>
        <span className="metric-label">
          {contract.createdAt ? formatDateTime(contract.createdAt) : ''}
        </span>
      </div>
      {canManage && (
        <Button
          size="small"
          color="danger"
          fill="outline"
          loading={removing}
          disabled={removing}
          onClick={onRemove}
        >
          删除照片
        </Button>
      )}
      <Popup
        visible={preview && Boolean(url)}
        onClose={() => setPreview(false)}
        onMaskClick={() => setPreview(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
      >
        {url && (
          <img
            src={url}
            alt={contract.originalName}
            style={{ display: 'block', width: '100%', height: 'auto' }}
          />
        )}
      </Popup>
    </article>
  );
}

import { useEffect, useState } from 'react';
import { Image, Spin, Typography } from 'antd';
import type { LeaseContractResponseDto } from '@rental-hub/api-client';
import { fetchLeaseContractImage } from '../../lib/lease-contract';

interface ContractImageProps {
  leaseId: string;
  contract: LeaseContractResponseDto;
}

/** 单张合同照片：Bearer 鉴权拉取原图转 object URL，点击可用 antd 预览放大 */
export default function ContractImage({
  leaseId,
  contract,
}: ContractImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    fetchLeaseContractImage(leaseId, contract.id)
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
  }, [leaseId, contract.id]);

  if (failed) {
    return (
      <div
        style={{
          width: 120,
          height: 160,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px solid var(--ant-color-border)',
          borderRadius: 8,
        }}
      >
        <Typography.Text type="secondary">加载失败</Typography.Text>
      </div>
    );
  }

  return (
    <Spin spinning={!url}>
      <Image
        src={url ?? undefined}
        alt={contract.originalName}
        width={120}
        height={160}
        style={{ objectFit: 'cover', borderRadius: 8 }}
        preview={{ src: url ?? undefined }}
      />
    </Spin>
  );
}

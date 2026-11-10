import { Image, SpinLoading } from 'antd-mobile';
import { useEffect, useState } from 'react';

/** 使用当前登录态读取受保护合同原图，避免 img 直链丢失 Bearer。 */
export default function ContractImage({
  leaseId,
  contractId,
  alt,
}: {
  leaseId: string;
  contractId: string;
  alt: string;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let objectUrl = '';
    let active = true;
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    fetch(
      `${base}/api/v1/staff/leases/${leaseId}/contracts/${contractId}/file`,
      {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') ?? ''}`,
        },
      },
    )
      .then((response) => {
        if (!response.ok) throw new Error('load failed');
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [leaseId, contractId]);
  if (error) return <p>图片加载失败</p>;
  if (!src) return <SpinLoading />;
  return (
    <Image src={src} alt={alt} fit="contain" style={{ maxHeight: '60vh' }} />
  );
}

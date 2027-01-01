import { useEffect, useState } from 'react';

/** 仅在当前公寓会话中读取附件，退出详情或切图时释放临时地址。 */
export function Photo({ blob, name }: { blob: Blob; name?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [blob]);
  if (url && blob.type === 'application/pdf')
    return (
      <a href={url} download={name || '租约合同.pdf'}>
        下载 PDF 合同
      </a>
    );
  return url ? (
    <>
      <img className="tw:max-w-full" alt="合同照片" src={url} />
      <a href={url} download={name || '合同照片'}>
        下载合同照片
      </a>
    </>
  ) : null;
}

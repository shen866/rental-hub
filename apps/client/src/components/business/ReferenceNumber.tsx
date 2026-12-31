import { useState } from 'react';
import { Button, Disclosure, useSuccess } from '@rental-hub/ui';

/** 技术编号只在核对时展开，剪贴板不可用时仍可手选。 */
export function ReferenceNumber({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  const success = useSuccess();
  const [failed, fail] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      fail(false);
      success('已复制' + label);
    } catch {
      fail(true);
    }
  }
  return (
    <Disclosure
      summary={label}
      className="tw:text-caption tw:text-secondary tw:py-sm tw:wrap-anywhere"
    >
      <span className="tw:select-all tw:tabular-nums">{value}</span>
      <Button
        appearance="link"
        aria-label={'复制' + label}
        onClick={() => void copy()}
      >
        复制
      </Button>
      {failed && <small role="alert">请选中编号手动复制</small>}
    </Disclosure>
  );
}

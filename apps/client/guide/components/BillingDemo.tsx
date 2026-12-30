import { useState, type ReactElement } from 'react';
import { ApiError } from '@rental-hub/api-client';
import * as B from '../../src/components/business';
import * as U from '../../src/components/ui';
/** 展示基础写入入口和结果确认。完整的能力对照见业务场景。 */
export function BillingDemo({ name }: { name: string }) {
  const [errorKind, setErrorKind] = useState<'rejected' | 'unknown'>('unknown');
  const examples: Record<string, ReactElement> = {
    OperatingAction: (
      <B.OperatingAction
        id="demo"
        title="保存示例"
        run={() => Promise.resolve(true)}
        confirm="确认保存这条示例？"
      >
        <B.Amount defaultValue={100} />
      </B.OperatingAction>
    ),
    OperationError: (
      <U.Flex direction="column" gap="sm">
        <U.Segments
          label="错误类型"
          value={errorKind}
          onChange={(value) =>
            setErrorKind(value === 'rejected' ? 'rejected' : 'unknown')
          }
          items={[
            { value: 'rejected', label: '提交被拒绝' },
            { value: 'unknown', label: '结果未知' },
          ]}
        />
        <B.OperationError
          key={errorKind}
          error={
            errorKind === 'rejected'
              ? new ApiError(422, '房间已被其他租约占用', null)
              : new ApiError(503, '', null)
          }
          requireRefresh={errorKind === 'unknown'}
        />
        <small>
          {errorKind === 'rejected'
            ? '提交被拒绝时，页面会提示原因并保留已填内容。'
            : '如果无法确认是否保存成功，请先刷新核对，避免重复提交。'}
        </small>
      </U.Flex>
    ),
  };
  return examples[name];
}

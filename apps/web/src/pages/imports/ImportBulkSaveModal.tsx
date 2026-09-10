import { useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Modal, Space, Table, Typography } from 'antd';
import {
  getImportsControllerHandoverBillsQueryOptions,
  getImportsControllerHandoverBillsQueryKey,
  getMeterReadingsControllerListQueryOptions,
  useImportsControllerHandover,
} from '@rental-hub/api-client';
import type {
  ImportHandoverItemDto,
  ImportBulkItemDto,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { getDefaultHandover } from '../../lib/import-defaults';
import { getErrorMessage } from '../../lib/http';

/** 读取每个房间的真实资料，逐份展示和保存默认值，失败不影响其他房间。 */
export function ImportBulkSaveModal({
  items,
  onClose,
  onFinish,
}: {
  items: ImportHandoverItemDto[];
  onClose: () => void;
  onFinish: (result: { data: ImportBulkItemDto[] }) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(0);
  const client = useQueryClient();
  const mutation = useImportsControllerHandover();
  const bills = useQueries({
    queries: items.map(({ lease }) =>
      // 默认资料需按租约全部历史账单推算起收租日期，故按上限一次取满
      getImportsControllerHandoverBillsQueryOptions(lease.id, {
        pageSize: MAX_PAGE_SIZE,
      }),
    ),
  });
  const water = useQueries({
    queries: items.map(({ lease }) =>
      getMeterReadingsControllerListQueryOptions({
        roomId: lease.roomId,
        meterType: 'WATER',
        pageSize: MAX_PAGE_SIZE,
      }),
    ),
  });
  const power = useQueries({
    queries: items.map(({ lease }) =>
      getMeterReadingsControllerListQueryOptions({
        roomId: lease.roomId,
        meterType: 'POWER',
        pageSize: MAX_PAGE_SIZE,
      }),
    ),
  });
  const queries = [...bills, ...water, ...power];
  const loading = queries.some((query) => query.isFetching || query.isPending);
  const plans = items.map((item, index) => {
    const error = [bills[index], water[index], power[index]].some(
      (query) => query.isError,
    );
    const plan = getDefaultHandover(
      item.lease,
      bills[index].data?.data?.items ?? [],
      water[index].data?.data.items ?? [],
      power[index].data?.data.items ?? [],
    );
    return { ...item, ...plan, error };
  });
  const savable = plans.filter(
    (plan) => !plan.error && plan.summary.length > 0,
  );

  /** 对每份租约单独提交资料，按房间保留服务端校验失败的原因。 */
  const save = async () => {
    setSaving(true);
    const results: ImportBulkItemDto[] = [];
    for (const plan of plans) {
      try {
        if (plan.error) throw new Error('资料加载失败，请重试');
        if (!plan.summary.length)
          throw new Error('没有可自动保存的资料，请补充资料后再保存');
        await mutation.mutateAsync({
          leaseId: plan.lease.id,
          data: plan.values,
        });
        results.push({ leaseId: plan.lease.id, success: true });
        void client.invalidateQueries({
          queryKey: getImportsControllerHandoverBillsQueryKey(plan.lease.id),
        });
      } catch (error) {
        results.push({
          leaseId: plan.lease.id,
          success: false,
          error: getErrorMessage(error),
        });
      }
      setCompleted(results.length);
    }
    setSaving(false);
    onFinish({ data: results });
  };

  return (
    <Modal
      open
      title={`批量保存 ${items.length} 份租约资料`}
      width={800}
      onCancel={() => !saving && onClose()}
      closable={!saving}
      maskClosable={!saving}
      confirmLoading={saving}
      okText={
        saving
          ? `已处理 ${completed}/${items.length} 份`
          : `确认保存 ${savable.length} 份`
      }
      okButtonProps={{ disabled: loading || !savable.length }}
      onOk={() => void save()}
      cancelButtonProps={{ disabled: saving }}
    >
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          title="请核对各房间的默认账期和水电读数"
          description="只保存下表列出的未确认资料，已确认项目保留。未知金额、合同期限及账单已收款需单独补充；保存后仍需确认启用。若需修改默认值，请返回列表打开补充资料。"
        />
        {plans.some((plan) => plan.error) && (
          <Button
            disabled={loading || saving}
            onClick={() => {
              queries
                .filter((query) => query.isError)
                .forEach((query) => {
                  void query.refetch();
                });
            }}
          >
            重试加载失败的资料
          </Button>
        )}
        <Table
          rowKey={(plan) => plan.lease.id}
          dataSource={plans}
          loading={loading}
          pagination={{ pageSize: 10 }}
          columns={[
            {
              title: '房间',
              render: (_, plan) =>
                `${plan.lease.room?.apartment?.name ?? ''} ${plan.lease.room?.roomNo ?? ''}`,
            },
            {
              title: '本次保存资料',
              render: (_, plan) =>
                plan.error ? (
                  <Typography.Text type="danger">资料加载失败</Typography.Text>
                ) : (
                  <Space orientation="vertical">
                    {(plan.summary.length
                      ? plan.summary
                      : ['暂无可自动保存资料，请单独补充']
                    ).map((line) => (
                      <Typography.Text key={line}>{line}</Typography.Text>
                    ))}
                  </Space>
                ),
            },
          ]}
        />
      </Space>
    </Modal>
  );
}

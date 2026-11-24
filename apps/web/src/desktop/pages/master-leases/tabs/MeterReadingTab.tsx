import { useState } from 'react';
import { App, Button, Space, Table } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { MeterReadingCorrectModal } from '../../../components';
import { mergeReadingsByMonth } from '../../../lib/meter-reading';
import { useErrorMessage } from '../../../lib/http';

const PAGE_SIZE = 20;

/** 浏览当前合同的总表历史，逐条更正并保留审计原因。 */
export function MeterReadingTab({ masterLeaseId }: { masterLeaseId: string }) {
  const navigate = useNavigate();
  const permissions = useAuth().user?.role?.permissions ?? [];
  const canManage =
    permissions.includes('*') || permissions.includes('expense:manage');
  const [page, setPage] = useState(1);
  const [row, setRow] = useState<
    ReturnType<typeof mergeReadingsByMonth>[number] | null
  >(null);
  const query = useMeterReadingsControllerList({
    masterLeaseId,
    meterScope: 'APARTMENT',
    page,
    pageSize: PAGE_SIZE,
  });
  const client = useQueryClient();
  const { message } = App.useApp();
  const correction = useMasterMeterReadingsControllerCorrect({
    mutation: {
      onError: useErrorMessage(),
      onSuccess: async () => {
        setRow(null);
        message.success('已更正总表读数');
        await client.invalidateQueries();
      },
    },
  });
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      {canManage && (
        <Button
          onClick={() =>
            void navigate(
              `/meter-readings?tab=master&masterLeaseId=${masterLeaseId}`,
            )
          }
        >
          去抄表
        </Button>
      )}
      <Table
        rowKey="id"
        loading={query.isLoading}
        dataSource={query.data?.data.items}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: query.data?.data.total,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          {
            title: '月份',
            dataIndex: 'month',
            render: (value: string) => value.slice(0, 7),
          },
          {
            title: '表计',
            render: (_, reading) =>
              reading.meterType === 'WATER' ? '水表' : '电表',
          },
          { title: '读数', dataIndex: 'value' },
          { title: '备注', dataIndex: 'note' },
          { title: '更正原因', dataIndex: 'correctionNote' },
          ...(canManage
            ? [
                {
                  title: '操作',
                  render: (_: unknown, reading: MeterReadingResponseDto) => (
                    <Button
                      type="link"
                      onClick={() => {
                        setRow(mergeReadingsByMonth([reading])[0]);
                      }}
                    >
                      更正
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      <MeterReadingCorrectModal
        scope="master"
        open={!!row}
        row={row}
        title="更正总表读数"
        confirmLoading={correction.isPending}
        onCancel={() => setRow(null)}
        onSubmit={([item], reason) => {
          if (item)
            correction.mutate({
              readingId: item.readingId,
              data: { value: item.value, month: item.month, reason },
            });
        }}
      />
    </Space>
  );
}

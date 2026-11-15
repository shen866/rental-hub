import { Button, Form, Input, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useMasterMeterReadingsControllerCorrect,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  type MasterLeaseReadingTaskDto,
  type MeterReadingResponseDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { formatDate, formatDateTime, getErrorMessage } from '../../lib/format';

type ReadingTask = MeterReadingTaskDto | MasterLeaseReadingTaskDto;

/** 按房间或拿房合同查看读数记录并执行有留痕的更正。 */
export default function MeterReadingHistoryPopup({
  task,
  canManage,
  onClose,
}: {
  task: ReadingTask | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [correcting, setCorrecting] = useState<MeterReadingResponseDto | null>(
    null,
  );
  const roomScope = Boolean(task && 'roomNo' in task);
  const query = task
    ? 'roomNo' in task
      ? { roomId: task.roomId, pageSize: 1000 }
      : { masterLeaseId: task.masterLeaseId, pageSize: 1000 }
    : undefined;
  const history = useMeterReadingsControllerList(query, {
    query: { enabled: Boolean(task) },
  });
  const refresh = async () => {
    setCorrecting(null);
    await queryClient.invalidateQueries();
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const correctRoom = useMeterReadingsControllerCorrect({
    mutation: {
      onSuccess: refresh,
      onError,
    },
  });
  const correctMaster = useMasterMeterReadingsControllerCorrect({
    mutation: {
      onSuccess: refresh,
      onError,
    },
  });
  const rows = history.data?.data.items ?? [];
  const submitCorrection = (values: { value: string; reason: string }) => {
    if (!correcting) return;
    const data = { value: Number(values.value), reason: values.reason.trim() };
    if (roomScope) {
      correctRoom.mutate({ id: correcting.id, data });
    } else {
      correctMaster.mutate({ readingId: correcting.id, data });
    }
  };
  const mutationPending = correctRoom.isPending || correctMaster.isPending;

  return (
    <>
      <Popup
        visible={Boolean(task)}
        onClose={onClose}
        onMaskClick={onClose}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">历史抄表记录</h2>
          <p className="popup-subtitle">
            {task &&
              ('roomNo' in task
                ? `${task.apartmentName} · ${task.roomNo}`
                : `${task.apartmentName} · ${task.landlordName}`)}
          </p>
          <AsyncContent
            loading={history.isLoading}
            error={history.error}
            empty={!rows.length}
            onRetry={() => void history.refetch()}
          >
            <div className="record-list">
              {rows.map((reading) => (
                <article className="record-row" key={reading.id}>
                  <div className="record-row-main">
                    <strong>
                      {reading.meterType === 'WATER' ? '水表' : '电表'} ·{' '}
                      {formatDate(reading.month)}
                    </strong>
                    <strong>{reading.value}</strong>
                  </div>
                  <div className="record-row-description">
                    表号 {reading.meterCode} · 衔接量 {reading.usageOffset}
                  </div>
                  {reading.transition && (
                    <div className="record-row-description">
                      {reading.transition.kind === 'REPLACEMENT'
                        ? '换表'
                        : '回零'}
                      ：{reading.transition.reason}
                    </div>
                  )}
                  {reading.correctedAt && (
                    <div className="record-row-description">
                      更正于 {formatDateTime(reading.correctedAt)} ·{' '}
                      {reading.correctionNote}
                    </div>
                  )}
                  {canManage && (
                    <Button size="small" onClick={() => setCorrecting(reading)}>
                      更正读数
                    </Button>
                  )}
                </article>
              ))}
            </div>
          </AsyncContent>
        </div>
      </Popup>
      {correcting && (
        <Popup
          visible
          onClose={() => setCorrecting(null)}
          onMaskClick={() => setCorrecting(null)}
          bodyClassName="bottom-sheet-body"
          showCloseButton
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">更正抄表读数</h2>
            <p className="popup-subtitle">
              {correcting.meterType === 'WATER' ? '水表' : '电表'} ·{' '}
              {formatDate(correcting.month)}。更正会留痕
              {roomScope ? '并重算关联账单。' : '，不影响房东水电账单。'}
            </p>
            <Form
              initialValues={{ value: String(correcting.value) }}
              onFinish={submitCorrection}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={mutationPending}
                  disabled={mutationPending}
                >
                  保存更正
                </Button>
              }
            >
              <Form.Item
                name="value"
                label="正确读数"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
              <Form.Item
                name="reason"
                label="更正原因"
                rules={[{ required: true }, { max: 200 }]}
              >
                <Input placeholder="请说明更正原因" />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
    </>
  );
}

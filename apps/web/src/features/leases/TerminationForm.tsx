import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useLeasesControllerTerminate,
  type LeaseDetailResponseDto,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';

const today = () => new Date().toISOString().slice(0, 10);

/** 创建默认一步结算的退租表单。 */
function createInitialDraft() {
  return {
    terminateDate: today(),
    terminationReason: '',
    rentSettlementMode: 'MONTHLY' as TerminateLeaseDto['rentSettlementMode'],
    dailyRent: '',
    dailyRentStartDate: '',
    initiateOnly: 'SETTLE',
    inspectionNote: '',
    damageDeduction: '',
    finalWaterReading: '',
    finalPowerReading: '',
  };
}

type TerminationDraft = ReturnType<typeof createInitialDraft>;

const optionalNumber = (value: string) =>
  value.trim() === '' ? undefined : Number(value);

/** 仅在一步结算时提交租金与验收字段，两阶段退租只记录发起事实。 */
function toTerminateLeaseDto(draft: TerminationDraft): TerminateLeaseDto {
  const initiateOnly = draft.initiateOnly === 'INITIATE';
  return {
    terminateDate: draft.terminateDate,
    terminationReason: (draft.terminationReason ||
      undefined) as TerminateLeaseDto['terminationReason'],
    initiateOnly,
    ...(initiateOnly
      ? {}
      : {
          rentSettlementMode: draft.rentSettlementMode,
          dailyRent:
            draft.rentSettlementMode === 'DAILY'
              ? Number(draft.dailyRent)
              : undefined,
          dailyRentStartDate:
            draft.rentSettlementMode === 'DAILY'
              ? draft.dailyRentStartDate || undefined
              : undefined,
          inspectionNote: draft.inspectionNote.trim() || undefined,
          damageDeduction: optionalNumber(draft.damageDeduction),
          finalWaterReading: optionalNumber(draft.finalWaterReading),
          finalPowerReading: optionalNumber(draft.finalPowerReading),
          refundMethod: 'BANK_TRANSFER',
        }),
  };
}

/** 发起两阶段退租或一步完成验收结算。 */
export default function TerminationForm({
  lease,
  open,
  onClose,
  onSettled,
}: {
  lease: LeaseDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSettled: (result: TerminateLeaseResultDto) => void;
}) {
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  const [draft, setDraft] = useState<TerminationDraft>(createInitialDraft);
  const terminate = useLeasesControllerTerminate({
    mutation: {
      async onSuccess(response, variables) {
        await refresh();
        if (variables.data.initiateOnly) {
          Toast.show('退租已发起，验收单已创建');
          setDraft(createInitialDraft());
          onClose();
          void navigate('/checkouts');
          return;
        }
        if (!response.data) {
          Toast.show('退租接口未返回结算结果');
          return;
        }
        Toast.show('退租结算已完成');
        onSettled(response.data);
        setDraft(createInitialDraft());
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const update = <Key extends keyof TerminationDraft>(
    key: Key,
    value: TerminationDraft[Key],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  /** 按提前退租、日租和结算方式校验后调用真实退租接口。 */
  const handleSubmit = () => {
    const isEarly = Boolean(
      lease.endDate && draft.terminateDate < lease.endDate.slice(0, 10),
    );
    if (!draft.terminateDate) {
      Toast.show('请选择退租日期');
      return;
    }
    if (isEarly && !draft.terminationReason) {
      Toast.show('提前退租必须选择退租发起方式');
      return;
    }
    if (
      draft.initiateOnly === 'SETTLE' &&
      draft.rentSettlementMode === 'DAILY' &&
      (!Number.isFinite(Number(draft.dailyRent)) ||
        Number(draft.dailyRent) <= 0)
    ) {
      Toast.show('按日结算请填写有效的独立日租金');
      return;
    }
    terminate.mutate({ id: lease.id, data: toTerminateLeaseDto(draft) });
  };

  const isEarly = Boolean(
    lease.endDate && draft.terminateDate < lease.endDate.slice(0, 10),
  );
  const oneStep = draft.initiateOnly === 'SETTLE';

  return (
    <FormSheet
      open={open}
      title="发起退租"
      subtitle={`${lease.room.apartment.name} · ${lease.room.roomNo}`}
      submitText={oneStep ? '验收并完成结算' : '创建退租验收单'}
      loading={terminate.isPending}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Form layout="vertical">
        <Form.Item label="退租日期" required>
          <Input
            type="date"
            value={draft.terminateDate}
            onChange={(value) => update('terminateDate', value)}
          />
        </Form.Item>
        <Form.Item label="退租发起方式" required={isEarly}>
          <Selector
            options={[
              { value: 'TENANT', label: '租客单方' },
              { value: 'LANDLORD', label: '房东单方' },
              { value: 'MUTUAL', label: '双方协商' },
            ]}
            value={draft.terminationReason ? [draft.terminationReason] : []}
            onChange={(value) => update('terminationReason', value[0] ?? '')}
          />
          {isEarly && <small className="lease-form-help">提前退租必填</small>}
        </Form.Item>
        <Form.Item label="办理方式" required>
          <Selector
            options={[
              { value: 'INITIATE', label: '两阶段：稍后验收结算' },
              { value: 'SETTLE', label: '一步完成验收结算' },
            ]}
            value={[draft.initiateOnly]}
            onChange={(value) => update('initiateOnly', value[0] ?? 'SETTLE')}
          />
        </Form.Item>
        {oneStep && (
          <>
            <Form.Item label="租金结算方式" required>
              <Selector
                options={[
                  { value: 'MONTHLY', label: 'MONTHLY · 完整月租' },
                  { value: 'DAILY', label: 'DAILY · 独立日租' },
                ]}
                value={[draft.rentSettlementMode ?? 'MONTHLY']}
                onChange={(value) =>
                  update('rentSettlementMode', value[0] ?? 'MONTHLY')
                }
              />
            </Form.Item>
            {draft.rentSettlementMode === 'DAILY' && (
              <div className="form-two">
                <Form.Item label="独立日租金" required>
                  <Input
                    type="number"
                    min={0}
                    value={draft.dailyRent}
                    onChange={(value) => update('dailyRent', value)}
                    placeholder="元 / 天"
                  />
                </Form.Item>
                <Form.Item label="转日租起始日">
                  <Input
                    type="date"
                    value={draft.dailyRentStartDate}
                    onChange={(value) => update('dailyRentStartDate', value)}
                  />
                </Form.Item>
              </div>
            )}
            <Form.Item label="定损扣款">
              <Input
                type="number"
                min={0}
                value={draft.damageDeduction}
                onChange={(value) => update('damageDeduction', value)}
                placeholder="选填，由后端计入结算"
              />
            </Form.Item>
            <div className="form-two">
              <Form.Item label="终表水表读数">
                <Input
                  type="number"
                  min={0}
                  value={draft.finalWaterReading}
                  onChange={(value) => update('finalWaterReading', value)}
                />
              </Form.Item>
              <Form.Item label="终表电表读数">
                <Input
                  type="number"
                  min={0}
                  value={draft.finalPowerReading}
                  onChange={(value) => update('finalPowerReading', value)}
                />
              </Form.Item>
            </div>
            <Form.Item label="验收说明">
              <Input
                value={draft.inspectionNote}
                onChange={(value) => update('inspectionNote', value)}
                placeholder="选填"
              />
            </Form.Item>
          </>
        )}
      </Form>
    </FormSheet>
  );
}

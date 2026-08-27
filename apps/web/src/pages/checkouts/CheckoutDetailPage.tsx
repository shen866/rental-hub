import { useState } from 'react';
import { App, Button, Descriptions, Form, Input, Modal, Spin } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
} from '@rental-hub/api-client';
import type { Settlement } from '@rental-hub/api-client';
import {
  DetailHeader,
  EnumStatusTag,
  PageCard,
  StatusTag,
} from '../../components';
import { CHECKOUT_STATUS, SETTLEMENT_STATUS } from '../../constants/enums';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

type CheckoutDetail = {
  id: string;
  leaseId?: string | null;
  masterLeaseId?: string | null;
  status: string;
  inspectionNote?: string | null;
  damageDeduction: number;
  terminateDate?: string | null;
  finalWaterReading?: number | null;
  finalPowerReading?: number | null;
  tailBillId?: string | null;
  createdAt: string;
  updatedAt: string;
  settlement?: Settlement | null;
  lease?: {
    id: string;
    startDate: string;
    endDate: string;
    rentAmount: number;
    depositAmount: number;
    keyDepositAmount: number;
    waterUnitPrice: number;
    powerUnitPrice: number;
    roomId: string;
    room?: { roomNo?: string; apartment?: { name?: string } } | null;
    tenant?: { name?: string } | null;
  } | null;
  masterLease?: {
    id: string;
    startDate: string;
    endDate: string;
    apartment?: { name?: string } | null;
    landlord?: { name?: string } | null;
  } | null;
};

/** 检测是否提前退租：退租日期早于租约/合同结束日 */
function isEarlyTermination(checkout: CheckoutDetail): boolean {
  const end = checkout.lease?.endDate ?? checkout.masterLease?.endDate;
  if (!end || !checkout.terminateDate) return false;
  return dayjs(checkout.terminateDate).isBefore(dayjs(end), 'day');
}

/** 根据状态为每一步生成状态 class */
function stepClass(status: string, stepIdx: 1 | 2 | 3 | 4): string {
  if (status === 'VOID') return stepIdx <= 3 ? 'done' : 'error';
  switch (status) {
    case 'PENDING':
      // ① done（退租申请已确认），② process（验收中），③ 待录入，④ 未开始
      if (stepIdx === 1) return 'done';
      if (stepIdx === 2) return 'process';
      return '';
    case 'INSPECTED':
      // ①②③ done，④ process
      if (stepIdx <= 3) return 'done';
      return 'process';
    case 'SETTLED':
      return 'done';
    default:
      return stepIdx === 1 ? 'process' : '';
  }
}

function stepDesc(status: string, stepIdx: 1 | 2 | 3 | 4): string {
  if (status === 'VOID') return stepIdx === 4 ? '已作废' : '已完成';
  switch (status) {
    case 'PENDING':
      if (stepIdx === 1) return '已确认';
      if (stepIdx === 2) return '进行中';
      if (stepIdx === 3) return '待录入';
      return '待确认';
    case 'INSPECTED':
      if (stepIdx <= 2) return '已完成';
      if (stepIdx === 3) return '已录入';
      return '待确认';
    case 'SETTLED':
      if (stepIdx === 4) return '已结算';
      return '已完成';
    default:
      return '—';
  }
}

/** 验收单详情（F-5/F-17~F-21）：页头身份区 + 四步向导 + 结算单快照 + 作废重算 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const { data, isLoading } = useCheckoutsControllerGetById(id);
  const checkout = (data?.data ?? null) as CheckoutDetail | null;

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidForm] = Form.useForm<{ reason: string }>();

  const voidMutation = useCheckoutsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('结算已作废，租约/合同已回退，可重新结算');
        setVoidOpen(false);
        voidForm.resetFields();
      },
      onError: showError,
    },
  });

  if (isLoading) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!checkout) {
    return (
      <div className="ux-card">
        <div className="ux-empty">
          <div className="e-ic">⚠︎</div>验收单不存在
        </div>
      </div>
    );
  }

  const isTenantSide = !!checkout.leaseId;
  const settlement = checkout.settlement ?? null;
  const canVoid = checkout.status === 'SETTLED';
  const early = isEarlyTermination(checkout);
  const isVoided = checkout.status === 'VOID';
  const endDate = checkout.lease?.endDate ?? checkout.masterLease?.endDate;

  // 关联对象摘要
  const targetLabel = isTenantSide
    ? `${checkout.lease?.room?.apartment?.name ?? ''} ${checkout.lease?.room?.roomNo ?? ''} · ${checkout.lease?.tenant?.name ?? ''}`
    : `${checkout.masterLease?.apartment?.name ?? ''}（房东：${checkout.masterLease?.landlord?.name ?? ''}）`;

  const leasePeriod = isTenantSide
    ? `${formatDate(checkout.lease?.startDate)} ~ ${formatDate(checkout.lease?.endDate)}`
    : `${formatDate(checkout.masterLease?.startDate)} ~ ${formatDate(checkout.masterLease?.endDate)}`;

  // 押金情况（只读展示）
  const depositDesc =
    isTenantSide && checkout.lease
      ? `房租押金 ${formatAmount(checkout.lease.depositAmount)} ＋ 钥匙押金 ${formatAmount(checkout.lease.keyDepositAmount)}`
      : '-';

  return (
    <div>
      {/* 页头身份区：返回 + 首字块 + 标题 + 状态标签 + 关键编号 + 危险操作 */}
      <DetailHeader
        avatarText={targetLabel.replace(/^[^·\w\u4e00-\u9fa5]*/, '')[0] ?? '退'}
        title={`退房结算 · ${targetLabel}`}
        tags={
          <>
            {early && <StatusTag tone="red">提前退租</StatusTag>}
            {isTenantSide ? (
              <StatusTag tone="blue">租客退租</StatusTag>
            ) : (
              <StatusTag tone="indigo">房东退房</StatusTag>
            )}
            <EnumStatusTag map={CHECKOUT_STATUS} value={checkout.status} />
          </>
        }
        sub={
          <>
            {leasePeriod} ｜ 退租日期 {formatDate(checkout.terminateDate)}
          </>
        }
        actions={
          canVoid ? (
            <Button danger onClick={() => setVoidOpen(true)}>
              作废重算
            </Button>
          ) : undefined
        }
        onBack={() => void navigate('/checkouts')}
      />

      {/* 向导步骤条（原型 ux-steps） */}
      <div
        className="ux-card"
        style={{ marginBottom: 16, padding: '16px 20px 20px' }}
      >
        <div className="ux-steps">
          {([1, 2, 3, 4] as const).map((n) => {
            const titles: Record<number, string> = {
              1: '退租申请',
              2: '验收定损',
              3: '尾期抄表',
              4: '结算',
            };
            const noCls = stepClass(checkout.status, n);
            const desc = stepDesc(checkout.status, n);
            const displayNo =
              noCls === 'done' ? '✓' : noCls === 'error' ? '✕' : `${n}`;
            return (
              <div key={n} className={`ux-step ${noCls}`}>
                <div className="no">{displayNo}</div>
                <div className="tt">{titles[n]}</div>
                <div className="desc">{desc}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ① 退租申请（摘要只读） */}
      <PageCard title="① 退租申请">
        <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }}>
          <Descriptions.Item label="关联对象">{targetLabel}</Descriptions.Item>
          <Descriptions.Item label="租约/合同期限">
            {leasePeriod}
          </Descriptions.Item>
          <Descriptions.Item label="退租/退房日期">
            {formatDate(checkout.terminateDate)}
          </Descriptions.Item>
          {early && (
            <Descriptions.Item label="提前退租">
              <StatusTag tone="red">是</StatusTag>
              <span className="ux-note" style={{ marginLeft: 8 }}>
                退租日早于租约结束日 {formatDate(endDate)}
              </span>
            </Descriptions.Item>
          )}
          <Descriptions.Item label="创建时间">
            {formatDateTime(checkout.createdAt)}
          </Descriptions.Item>
        </Descriptions>
      </PageCard>

      {/* ② 验收定损 */}
      <PageCard title="② 验收定损">
        <div className="ux-alert info" style={{ marginBottom: 14 }}>
          <span>💡</span>
          <span>
            损坏赔偿价目可协商，由处理人最终录入。押金只在结算时抵扣，平时不能抵日常账单。
          </span>
        </div>
        <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }}>
          <Descriptions.Item label="验收说明" span={3}>
            {checkout.inspectionNote ?? (
              <span style={{ color: '#9ca3af' }}>未填写</span>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="损坏扣款（定损）">
            <span
              style={{
                color:
                  checkout.damageDeduction > 0
                    ? 'var(--danger)'
                    : 'var(--text-1)',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatAmount(checkout.damageDeduction)}
            </span>
          </Descriptions.Item>
          <Descriptions.Item label="押金情况" span={2}>
            {depositDesc}
          </Descriptions.Item>
        </Descriptions>
      </PageCard>

      {/* ③ 尾期抄表 */}
      <PageCard title="③ 尾期抄表">
        <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }}>
          <Descriptions.Item label="水表终表读数">
            {checkout.finalWaterReading ?? (
              <span style={{ color: '#9ca3af' }}>未录入</span>
            )}
            {checkout.finalWaterReading != null && (
              <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 6 }}>
                吨
              </span>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="电表终表读数">
            {checkout.finalPowerReading ?? (
              <span style={{ color: '#9ca3af' }}>未录入</span>
            )}
            {checkout.finalPowerReading != null && (
              <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 6 }}>
                度
              </span>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="尾期水电费">
            <span
              style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
            >
              {formatAmount(settlement?.utilityAmount ?? 0)}
            </span>
          </Descriptions.Item>
        </Descriptions>
      </PageCard>

      {/* ④ 结算单 */}
      <PageCard title="④ 结算单">
        {/* 作废提示 */}
        {isVoided && settlement && (
          <div className="ux-alert warning" style={{ marginBottom: 14 }}>
            <span>⚠︎</span>
            <div>
              <b>该结算单已作废</b>
              <div style={{ marginTop: 4, fontSize: 13 }}>
                作废原因：{settlement.voidReason ?? '-'}
              </div>
              <div style={{ marginTop: 2, fontSize: 13 }}>
                作废时间：{formatDateTime(settlement.voidedAt)}
              </div>
              <div
                style={{ marginTop: 4, fontSize: 12.5, color: 'var(--text-2)' }}
              >
                租约/合同已回退至结算前状态，可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
              </div>
            </div>
          </div>
        )}

        {/* 提前退租结算提示 */}
        {early && !isVoided && settlement?.status === 'SETTLED' && (
          <div className="ux-alert warning" style={{ marginBottom: 14 }}>
            <span>⚠︎</span>
            <div>
              <b>
                提前退租（退租日 {formatDate(checkout.terminateDate)}{' '}
                早于租约结束日 {formatDate(endDate)}）
              </b>
              <div
                style={{ marginTop: 4, fontSize: 12.5, color: 'var(--text-2)' }}
              >
                规则：默认押金不退。如已与租客协商豁免，豁免原因已在结算单留痕。
              </div>
            </div>
          </div>
        )}

        {!settlement && !isVoided && (
          <div className="ux-note">暂无结算单（尚未完成结算或未生成）</div>
        )}

        {/* 结算单快照：原型风格 .settle-snapshot */}
        {settlement && (
          <div className="settle-snapshot">
            <div className="s-head">
              <span className="st">
                结算单 · {settlement.id.slice(0, 12).toUpperCase()}
              </span>
              <EnumStatusTag
                map={SETTLEMENT_STATUS}
                value={settlement.status}
              />
            </div>
            <div className="row">
              <span className="lbl">
                {isTenantSide ? '未结账单金额' : '未结应付金额'}
              </span>
              <span className="val">
                {formatAmount(settlement.unpaidAmount)}
              </span>
            </div>
            <div className="row">
              <span className="lbl">尾期水电</span>
              <span className="val">
                {formatAmount(settlement.utilityAmount)}
              </span>
            </div>
            <div className="row danger">
              <span className="lbl">损坏扣款</span>
              <span className="val">
                − {formatAmount(settlement.damageAmount)}
              </span>
            </div>
            <div className="row neg">
              <span className="lbl">押金抵扣额</span>
              <span className="val">
                − {formatAmount(settlement.depositAppliedAmount)}
              </span>
            </div>
            <div className="row success">
              <span className="lbl">押金退回额</span>
              <span className="val">
                + {formatAmount(settlement.depositReturnedAmount)}
              </span>
            </div>
            <div
              className={`row total ${settlement.outstandingAmount > 0 ? 'danger' : 'success'}`}
            >
              <span className="lbl">
                {isTenantSide
                  ? '尾账差额（租客倒欠）'
                  : '尾账差额（二房东补付）'}
              </span>
              <span className="val">
                {formatAmount(settlement.outstandingAmount)}
              </span>
            </div>
            <div className="s-foot">
              {settlement.outstandingAmount > 0
                ? '押金不足抵扣，系统已自动生成补收账单向租客收取。'
                : '押金抵扣后余款已自动退还，尾账已结清。'}
            </div>
            <div className="ux-note" style={{ marginTop: 8 }}>
              结算时间：{formatDateTime(settlement.createdAt)}
            </div>
          </div>
        )}
      </PageCard>

      {/* 作废重算弹窗 */}
      <Modal
        title="作废结算（重算）"
        open={voidOpen}
        onCancel={() => setVoidOpen(false)}
        onOk={() => voidForm.submit()}
        confirmLoading={voidMutation.isPending}
        destroyOnHidden
        okText="✓ 确认作废"
        cancelText="取消"
      >
        <div className="ux-note" style={{ marginBottom: 14 }}>
          作废后结算单与验收单置为已作废并留痕；租约/合同回退至结算前状态、房间回退占用；
          之后可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
        </div>
        <Form
          form={voidForm}
          layout="vertical"
          preserve={false}
          onFinish={(values) => {
            voidMutation.mutate({
              id: checkout.id,
              data: { reason: values.reason },
            });
          }}
        >
          <Form.Item
            name="reason"
            label="作废原因（必填，留痕）"
            rules={[{ required: true, message: '请输入作废原因' }]}
          >
            <Input.TextArea
              rows={3}
              placeholder="如：定损金额录入错误"
              className="ux-textarea"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

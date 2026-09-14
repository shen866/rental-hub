import RefundButton from '../../components/RefundButton';
import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Empty,
  Form,
  Input,
  Modal,
  Space,
  Spin,
  Steps,
  Tooltip,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useBillsControllerGetById,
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
import {
  BILL_STATUS,
  CHECKOUT_STATUS,
  SETTLEMENT_STATUS,
} from '../../constants/enums';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';
import { isEarlyTermination, terminationReasonLabel } from '../../lib/checkout';
import { useErrorMessage } from '../../lib/http';
import { ManualExpenseModal } from '../expenses/ManualExpenseModal';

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
  settlementBillId?: string | null;
  createdAt: string;
  updatedAt: string;
  settlement?: Settlement | null;
  lease?: {
    id: string;
    startDate: string;
    /** null = 自动续租中的不定期租约 */
    endDate: string | null;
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
    apartmentId: string;
    startDate: string;
    endDate: string;
    apartment?: { name?: string } | null;
    landlord?: { name?: string } | null;
  } | null;
};

/** 根据结算状态生成 antd Steps 的步骤状态。 */
function stepStatus(
  status: string,
  stepIdx: 1 | 2 | 3 | 4,
): 'wait' | 'process' | 'finish' | 'error' {
  if (status === 'VOID') return stepIdx <= 3 ? 'finish' : 'error';
  switch (status) {
    case 'PENDING':
      if (stepIdx === 1) return 'finish';
      if (stepIdx === 2) return 'process';
      return 'wait';
    case 'INSPECTED':
      if (stepIdx <= 3) return 'finish';
      return 'process';
    case 'SETTLED':
      return 'finish';
    default:
      return stepIdx === 1 ? 'process' : 'wait';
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

  const { data, isLoading, refetch } = useCheckoutsControllerGetById(id);
  const checkout = (data?.data ?? null) as CheckoutDetail | null;

  // 退租轧差结算账单（仅租客侧；作废重算后为 VOID 留痕）
  const settlementBillQuery = useBillsControllerGetById(
    checkout?.settlementBillId ?? '',
    { query: { enabled: !!checkout?.settlementBillId } },
  );
  const settlementBill = settlementBillQuery.data?.data || undefined;

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidForm] = Form.useForm<{ reason: string }>();
  const [lossOpen, setLossOpen] = useState(false);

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
      <Card>
        <Empty description="验收单不存在" />
      </Card>
    );
  }

  const isTenantSide = !!checkout.leaseId;
  const settlement = checkout.settlement ?? null;
  const canVoid = checkout.status === 'SETTLED';
  const early = checkout.settlement?.isEarly ?? isEarlyTermination(checkout);
  const isVoided = checkout.status === 'VOID';
  const endDate = checkout.lease?.endDate ?? checkout.masterLease?.endDate;
  // 房东侧清退完成：提供预填公寓与合同的清退损失登记入口
  const canRegisterLoss =
    !isTenantSide && checkout.status === 'SETTLED' && !!checkout.masterLease;

  // 跳到账单列表收该租约的待收账单（按房间视图一键收款，含结算轧差单）
  const goCollectBills = () =>
    void navigate(`/bills?collect=1&leaseId=${checkout.leaseId ?? ''}`);

  // 关联对象摘要
  const targetLabel = isTenantSide
    ? `${checkout.lease?.room?.apartment?.name ?? ''} ${checkout.lease?.room?.roomNo ?? ''} · ${checkout.lease?.tenant?.name ?? ''}`
    : `${checkout.masterLease?.apartment?.name ?? ''}（房东：${checkout.masterLease?.landlord?.name ?? ''}）`;

  const leasePeriod = isTenantSide
    ? `${formatDate(checkout.lease?.startDate)} ~ ${checkout.lease?.endDate ? formatDate(checkout.lease.endDate) : '不定期'}`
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
          canVoid || canRegisterLoss ? (
            <Space>
              {canRegisterLoss && (
                <Tooltip title="清退中发生的赔偿、维修等损失登记为经营支出，按发生月份计入台账">
                  <Button onClick={() => setLossOpen(true)}>
                    登记清退损失
                  </Button>
                </Tooltip>
              )}
              {canVoid && (
                <Button danger onClick={() => setVoidOpen(true)}>
                  作废重算
                </Button>
              )}
            </Space>
          ) : undefined
        }
        onBack={() => void navigate('/checkouts')}
      />

      <Card style={{ marginBottom: 16 }}>
        <Steps
          responsive
          items={(['退租申请', '验收定损', '尾期抄表', '结算'] as const).map(
            (title, index) => {
              const step = (index + 1) as 1 | 2 | 3 | 4;
              return {
                title,
                description: stepDesc(checkout.status, step),
                status: stepStatus(checkout.status, step),
              };
            },
          )}
        />
      </Card>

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
        <Alert
          type="info"
          showIcon
          title="损坏赔偿价目可协商，由处理人最终录入。定损计入结算账单，在轧差中从应退押金扣减。"
          style={{ marginBottom: 14 }}
        />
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
          <Alert
            type="warning"
            showIcon
            title="该结算单已作废"
            description={
              <div>
                <div style={{ marginTop: 4, fontSize: 13 }}>
                  作废原因：{settlement.voidReason ?? '-'}
                </div>
                <div style={{ marginTop: 2, fontSize: 13 }}>
                  作废时间：{formatDateTime(settlement.voidedAt)}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 12.5,
                    color: 'var(--text-2)',
                  }}
                >
                  租约/合同已回退至结算前状态，可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
                </div>
              </div>
            }
            style={{ marginBottom: 14 }}
          />
        )}

        {isTenantSide && settlement && (
          <>
            <Descriptions size="small" column={1} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="租金结算方式">
                {settlement.rentSettlementMode === 'DAILY'
                  ? '转日租结算'
                  : settlement.rentSettlementMode === 'MONTHLY'
                    ? '按完整月结算'
                    : '历史结算'}
              </Descriptions.Item>
              {settlement.rentSettlementMode === 'DAILY' && (
                <Descriptions.Item label="日租计费依据">
                  {formatDate(settlement.dailyRentStartDate)} 至{' '}
                  {formatDate(checkout.terminateDate)}，
                  {settlement.dailyRentDays} 天 ×{' '}
                  {formatAmount(settlement.dailyRent ?? 0)} 元/天
                </Descriptions.Item>
              )}
              <Descriptions.Item label="租金调整净额（正=补收、负=多退）">
                {formatAmount(settlement.rentAdjustmentAmount ?? 0)} 元
              </Descriptions.Item>
              <Descriptions.Item label="退租发起方式">
                {terminationReasonLabel(settlement.terminationReason)}
              </Descriptions.Item>
              <Descriptions.Item label="租客违约金（结算账单正项）">
                {formatAmount(settlement.tenantPenaltyAmount ?? 0)} 元
              </Descriptions.Item>
              <Descriptions.Item label="房东违约赔偿（结算账单负项）">
                {formatAmount(settlement.landlordCompensationAmount ?? 0)} 元
              </Descriptions.Item>
              <Descriptions.Item label="应退押金（按已收全额，扣减见结算账单）">
                {formatAmount(settlement.depositReturnedAmount)} 元
              </Descriptions.Item>
            </Descriptions>

            {checkout.settlementBillId && (
              <Card
                size="small"
                title="结算账单（轧差）"
                style={{ marginBottom: 16 }}
              >
                {settlementBillQuery.isLoading ? (
                  <Spin />
                ) : settlementBill ? (
                  <>
                    <Descriptions size="small" column={1}>
                      {(settlementBill.items ?? []).map((item) => (
                        <Descriptions.Item key={item.id} label={item.name}>
                          <span
                            style={{
                              fontVariantNumeric: 'tabular-nums',
                              color:
                                item.amount < 0
                                  ? 'var(--success)'
                                  : 'var(--text-1)',
                            }}
                          >
                            {item.amount < 0 ? '− ' : '+ '}
                            {formatAmount(Math.abs(item.amount))}
                          </span>
                        </Descriptions.Item>
                      ))}
                      <Descriptions.Item label="轧差净额">
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatAmount(settlementBill.totalAmount)} 元（
                          {settlementBill.totalAmount > 0
                            ? '租客补收'
                            : settlementBill.totalAmount < 0
                              ? '退付租客'
                              : '两清'}
                          ）
                        </strong>
                      </Descriptions.Item>
                      <Descriptions.Item label="收付状态">
                        <EnumStatusTag
                          map={BILL_STATUS}
                          value={settlementBill.status}
                        />
                      </Descriptions.Item>
                    </Descriptions>
                    {!isVoided &&
                      settlementBill.status === 'UNPAID' &&
                      settlementBill.totalAmount < 0 && (
                        <div style={{ marginTop: 12 }}>
                          <RefundButton
                            billId={settlementBill.id}
                            onSuccess={() => {
                              void settlementBillQuery.refetch();
                              void refetch();
                            }}
                          />
                        </div>
                      )}
                    {!isVoided &&
                      settlementBill.status === 'UNPAID' &&
                      settlementBill.totalAmount > 0 && (
                        <Alert
                          type="info"
                          showIcon
                          style={{ marginTop: 12 }}
                          title={`结算账单待补收 ${formatAmount(
                            settlementBill.totalAmount -
                              settlementBill.paidAmount,
                          )} 元，可到账单列表收款`}
                          action={
                            <Button
                              type="primary"
                              size="small"
                              onClick={goCollectBills}
                            >
                              去收款
                            </Button>
                          }
                        />
                      )}
                  </>
                ) : null}
              </Card>
            )}

            {(settlement.unpaidAmount ?? 0) > 0 && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                title={`周期账单未收 ${formatAmount(settlement.unpaidAmount)} 元`}
                description="原周期账单保持不变，退租后请到账单列表按原额继续收取。"
                action={
                  <Button type="primary" size="small" onClick={goCollectBills}>
                    去收款
                  </Button>
                }
              />
            )}
          </>
        )}

        {!settlement && !isVoided && (
          <div className="ux-note">暂无结算单（尚未完成结算或未生成）</div>
        )}

        {/* 结算单快照（房东侧）：原型风格 .settle-snapshot */}
        {!isTenantSide && settlement && (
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
                ? '剩余欠款保留在账单中，请到收款页面继续收取。'
                : '以上为结算时快照；请核对原账单中的实际收款、押金和租金退款记录。'}
            </div>
            <div className="ux-note" style={{ marginTop: 8 }}>
              结算时间：{formatDateTime(settlement.createdAt)}
            </div>
          </div>
        )}
      </PageCard>

      {/* 登记清退损失：预填公寓、合同与分类，按发生月份计入经营成本 */}
      {checkout.masterLease && (
        <ManualExpenseModal
          open={lossOpen}
          initial={{
            apartmentId: checkout.masterLease.apartmentId,
            masterLeaseId: checkout.masterLease.id,
            payee: checkout.masterLease.landlord?.name,
            expenseCategory: '清退损失',
          }}
          onClose={() => setLossOpen(false)}
          onSuccess={() => {
            setLossOpen(false);
          }}
        />
      )}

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
            <Input.TextArea rows={3} placeholder="请输入作废原因" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

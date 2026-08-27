import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
} from '@rental-hub/api-client';
import type { Settlement } from '@rental-hub/api-client';
import {
  CHECKOUT_STATUS,
  SETTLEMENT_STATUS,
  enumTag,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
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
  createdAt: string;
  settlement?: Settlement | null;
  lease?: {
    id: string;
    roomId: string;
    room?: { roomNo?: string; apartment?: { name?: string } } | null;
    tenant?: { name?: string } | null;
  } | null;
  masterLease?: {
    id: string;
    apartment?: { name?: string } | null;
    landlord?: { name?: string } | null;
  } | null;
};

/** 验收单详情（F-5）：验收信息 / 尾期抄表 / 定损 / 结算单展示 + 作废重算 */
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
      <Card>
        <Typography.Text>验收单不存在</Typography.Text>
      </Card>
    );
  }

  const isTenantSide = !!checkout.leaseId;
  const settlement = checkout.settlement ?? null;
  const canVoid = checkout.status === 'SETTLED';

  const onVoid = () => {
    voidForm.submit();
  };

  return (
    <Card
      title={
        <Space>
          <Link to="/checkouts">
            <Button type="text" icon={<ArrowLeftOutlined />} />
          </Link>
          <span>验收单详情</span>
          {isTenantSide ? (
            <Tag color="blue">租客退租</Tag>
          ) : (
            <Tag color="purple">房东退房</Tag>
          )}
          {enumTag(CHECKOUT_STATUS, checkout.status)}
        </Space>
      }
      extra={
        <Space>
          {canVoid && (
            <Popconfirm
              title="作废该结算？"
              description="结算单将置为已作废并留痕，租约/合同回退至结算前状态、房间回退占用，可重新发起退租/退房结算。已发生的收款与押金流水保留留痕。"
              onConfirm={() => setVoidOpen(true)}
            >
              <Button danger>作废重算</Button>
            </Popconfirm>
          )}
        </Space>
      }
    >
      <Card size="small" title="验收信息" style={{ marginBottom: 16 }}>
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 3 }}>
          <Descriptions.Item label="关联对象">
            {isTenantSide
              ? `${checkout.lease?.room?.apartment?.name ?? ''}-${checkout.lease?.room?.roomNo ?? ''}（租客：${checkout.lease?.tenant?.name ?? ''}）`
              : `${checkout.masterLease?.apartment?.name ?? ''}（房东：${checkout.masterLease?.landlord?.name ?? ''}）`}
          </Descriptions.Item>
          <Descriptions.Item label="退租/退房日期">
            {formatDate(checkout.terminateDate)}
          </Descriptions.Item>
          <Descriptions.Item label="损坏扣款（定损）">
            {formatAmount(checkout.damageDeduction)} 元
          </Descriptions.Item>
          <Descriptions.Item label="终表水表读数">
            {checkout.finalWaterReading ?? '-'}
          </Descriptions.Item>
          <Descriptions.Item label="终表电表读数">
            {checkout.finalPowerReading ?? '-'}
          </Descriptions.Item>
          <Descriptions.Item label="验收说明">
            {checkout.inspectionNote ?? '-'}
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">
            {formatDate(checkout.createdAt)}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small" title="结算单">
        {!settlement && (
          <Typography.Text type="secondary">
            暂无结算单（尚未完成结算或未生成）
          </Typography.Text>
        )}
        {settlement && (
          <>
            {settlement.status === 'VOID' && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="该结算单已作废"
                description={`作废原因：${settlement.voidReason ?? '-'}；作废时间：${formatDate(settlement.voidedAt)}`}
              />
            )}
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 3 }}>
              <Descriptions.Item label="结算单状态">
                {enumTag(SETTLEMENT_STATUS, settlement.status)}
              </Descriptions.Item>
              <Descriptions.Item
                label={isTenantSide ? '未结账单金额' : '未结应付金额'}
              >
                {formatAmount(settlement.unpaidAmount)} 元
              </Descriptions.Item>
              <Descriptions.Item label="尾期水电">
                {formatAmount(settlement.utilityAmount)} 元
              </Descriptions.Item>
              <Descriptions.Item label="损坏扣款">
                {formatAmount(settlement.damageAmount)} 元
              </Descriptions.Item>
              <Descriptions.Item label="押金抵扣额">
                {formatAmount(settlement.depositAppliedAmount)} 元
              </Descriptions.Item>
              <Descriptions.Item label="押金退回额">
                {formatAmount(settlement.depositReturnedAmount)} 元
              </Descriptions.Item>
              <Descriptions.Item
                label={isTenantSide ? '尾账差额（租客倒欠）' : '尾账差额（二房东补付）'}
              >
                <span
                  style={
                    settlement.outstandingAmount > 0
                      ? { color: '#cf1322' }
                      : undefined
                  }
                >
                  {formatAmount(settlement.outstandingAmount)} 元
                </span>
              </Descriptions.Item>
              <Descriptions.Item label="结算时间">
                {formatDate(settlement.createdAt)}
              </Descriptions.Item>
            </Descriptions>
          </>
        )}
      </Card>

      <Modal
        title="作废结算（重算）"
        open={voidOpen}
        onCancel={() => setVoidOpen(false)}
        onOk={onVoid}
        confirmLoading={voidMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          作废后结算单与验收单置为已作废并留痕；租约/合同回退至结算前状态、房间回退占用；
          之后可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
        </Typography.Paragraph>
        <Form form={voidForm} layout="vertical">
          <Form.Item
            name="reason"
            label="作废原因（必填，留痕）"
            rules={[{ required: true, message: '请输入作废原因' }]}
          >
            <Input.TextArea rows={3} placeholder="如：定损金额录入错误" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}

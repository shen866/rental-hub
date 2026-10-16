import { PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  DatePicker,
  Flex,
  Form,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { Dayjs } from 'dayjs';
import {
  useLandlordsControllerList,
  useMasterLeasesControllerSign,
} from '@rental-hub/api-client';
import type {
  Apartment,
  EscalationStepDto,
  SignMasterLeaseDtoRentCycle,
  SignMasterLeaseDtoStatus,
  SignMasterLeaseDtoUtilityBillingMode,
} from '@rental-hub/api-client';
import {
  enumOptions,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { useErrorMessage } from '../../lib/http';
import { EscalationFields } from './EscalationFields';
import { NewLandlordModal } from './NewLandlordModal';

interface SignFormValues {
  landlordId: string;
  startDate: Dayjs;
  endDate: Dayjs;
  rentCycle: SignMasterLeaseDtoRentCycle;
  rentAmount: number;
  depositAmount?: number;
  utilityBillingMode: SignMasterLeaseDtoUtilityBillingMode;
  /** METERED 时必填，LANDLORD_BILL 不提交 */
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  freeRentDays?: number;
  /** 免租月数（换算辅助：自动推算起收租日期） */
  freeRentMonths?: number;
  /** 起收租日期（计费口径：其前不产生应付） */
  rentStartDate?: Dayjs;
  escalations?: EscalationStepDto[];
  status: SignMasterLeaseDtoStatus;
}

/** 签约拿房合同弹窗：为指定公寓签约，支持就近添加新房东 */
export function SignMasterLeaseModal({
  open,
  apartment,
  onClose,
  onSigned,
}: {
  open: boolean;
  apartment: Apartment;
  onClose: () => void;
  onSigned: (leaseId: string) => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<SignFormValues>();
  const [newLandlordOpen, setNewLandlordOpen] = useState(false);

  // 弹窗打开时才拉取房东列表，避免宿主页面挂载即请求
  const { data: landlordData } = useLandlordsControllerList(
    { pageSize: 1000 },
    { query: { enabled: open } },
  );
  const landlordOptions = (landlordData?.data?.items ?? []).map((l) => ({
    label: l.name,
    value: l.id,
  }));

  const signMutation = useMasterLeasesControllerSign({
    mutation: {
      onSuccess: (res) => {
        message.success('签约成功');
        onClose();
        if (res.status === 201) {
          onSigned(res.data.id);
        }
      },
      onError: showError,
    },
  });

  const close = () => {
    setNewLandlordOpen(false);
    onClose();
  };

  const onSign = async () => {
    const values = await form.validateFields();
    // 房东直缴无需单价，提交时不带单价字段
    const isMetered = values.utilityBillingMode === 'METERED';
    signMutation.mutate({
      data: {
        apartmentId: apartment.id,
        landlordId: values.landlordId,
        startDate: values.startDate.format('YYYY-MM-DD'),
        endDate: values.endDate.format('YYYY-MM-DD'),
        rentCycle: values.rentCycle,
        rentAmount: values.rentAmount,
        depositAmount: values.depositAmount,
        utilityBillingMode: values.utilityBillingMode,
        ...(isMetered
          ? {
              waterUnitPrice: values.waterUnitPrice,
              powerUnitPrice: values.powerUnitPrice,
            }
          : {}),
        freeRentDays: values.freeRentDays,
        ...(values.rentStartDate
          ? { rentStartDate: values.rentStartDate.format('YYYY-MM-DD') }
          : {}),
        escalations: values.escalations,
        status: values.status,
      },
    });
  };

  return (
    <>
      <Modal
        title={`签约拿房合同 · ${apartment.name}`}
        open={open}
        onOk={() => void onSign()}
        confirmLoading={signMutation.isPending}
        onCancel={close}
        destroyOnHidden
        width={640}
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{
            status: 'DRAFT',
            utilityBillingMode: 'LANDLORD_BILL',
          }}
        >
          <Form.Item label="公寓">
            <Typography.Text>{apartment.name}</Typography.Text>
          </Form.Item>
          <Form.Item label="房东" required>
            <Flex gap={8}>
              <Form.Item
                name="landlordId"
                rules={[{ required: true, message: '请选择房东' }]}
                noStyle
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={landlordOptions}
                  placeholder="请选择房东"
                />
              </Form.Item>
              <DashedAddButton
                label="添加新房东"
                onClick={() => setNewLandlordOpen(true)}
              />
            </Flex>
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="startDate"
              label="开始日期"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请选择开始日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="结束日期"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请选择结束日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item
            name="rentCycle"
            label="账期"
            rules={[{ required: true, message: '请选择账期' }]}
          >
            <Select options={enumOptions(RENT_CYCLE)} />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="整租租金"
            rules={[{ required: true, message: '请输入租金' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="depositAmount" label="付房东押金（可选）">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="utilityBillingMode"
            label="水电结算方式"
            rules={[{ required: true, message: '请选择水电结算方式' }]}
          >
            <Select options={enumOptions(UTILITY_BILLING_MODE)} />
          </Form.Item>
          {/* 单价仅抄表结算时需要 */}
          <Form.Item noStyle shouldUpdate>
            {({ getFieldValue }) =>
              getFieldValue('utilityBillingMode') === 'METERED' && (
                <Space.Compact block>
                  <Form.Item
                    name="waterUnitPrice"
                    label="水费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入水费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                  <Form.Item
                    name="powerUnitPrice"
                    label="电费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入电费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Space.Compact>
              )
            }
          </Form.Item>
          <Form.Item
            name="freeRentDays"
            label="免租天数（仅记录展示，不参与计费）"
          >
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="freeRentMonths"
              label="免租月数（换算辅助）"
              style={{ width: '50%' }}
              extra="按 开始日期 + 免租月数 自动推算起收租日期"
            >
              <InputNumber
                min={0}
                precision={0}
                style={{ width: '100%' }}
                onChange={(value) => {
                  // 交接日期 + 免租月数 → 起收租日期；可手动微调
                  const start = form.getFieldValue('startDate') as
                    Dayjs | undefined;
                  if (!start || value === null || value === undefined) {
                    return;
                  }
                  form.setFieldValue(
                    'rentStartDate',
                    start.add(value, 'month'),
                  );
                }}
              />
            </Form.Item>
            <Form.Item
              name="rentStartDate"
              label="起收租日期（计费起点）"
              style={{ width: '50%' }}
              extra="该日期前不产生应付，缺省为开始日期"
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <EscalationFields />
          <Form.Item name="status" label="初始状态">
            <Radio.Group
              options={[
                { label: '草稿', value: 'DRAFT' },
                { label: '直接生效', value: 'ACTIVE' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <NewLandlordModal
        open={newLandlordOpen}
        onClose={() => setNewLandlordOpen(false)}
        onCreated={(landlordId) => {
          form.setFieldValue('landlordId', landlordId);
        }}
      />
    </>
  );
}

/** 「添加新房东」虚线按钮：房东下拉的就近补充入口 */
function DashedAddButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button type="dashed" icon={<PlusOutlined />} onClick={onClick}>
      {label}
    </Button>
  );
}

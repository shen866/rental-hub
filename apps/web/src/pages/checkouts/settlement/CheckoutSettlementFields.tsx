import type { CheckoutRentPeriodDto } from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { amountRule } from '../../../lib/amount-rule';
import { Button, Input, Radio, TextArea } from 'antd-mobile';
import { Fragment } from 'react';
import { useLeaseTerminationControllerTransferUtilityContext } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import CheckoutInspectionFeeFields from './CheckoutInspectionFeeFields';
import CheckoutMeterField from './CheckoutMeterField';
import CheckoutKeyCountField from './CheckoutKeyCountField';

/** 按退租步骤展示租金、验收及现场收退字段。 */
export default function CheckoutSettlementFields({
  leaseId,
  terminateDate,
  rentPeriod,
}: {
  leaseId: string;
  terminateDate: string;
  rentPeriod?: CheckoutRentPeriodDto;
}) {
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const history = useLeaseTerminationControllerTransferUtilityContext(
    leaseId,
    { terminateDate },
    { query: { enabled: canView } },
  );
  return (
    <>
      <Form.Item
        name="rentSettlementMode"
        label="租金结算方式"
        rules={[{ required: true, message: '请选择租金结算方式' }]}
      >
        <Radio.Group>
          <div
            className="flex flex-wrap gap-x-4 gap-y-3"
            role="radiogroup"
            aria-label="租金结算方式"
          >
            <Radio value="MONTHLY">按月结算（当月不退）</Radio>
            <Radio value="DAILY">转日租结算</Radio>
          </div>
        </Radio.Group>
      </Form.Item>
      <Form.Subscribe to={['rentSettlementMode']}>
        {(_, form) => {
          if (form.getFieldValue('rentSettlementMode') !== 'DAILY') return null;
          return (
            <Form.Item
              name="dailyRent"
              label="独立日租金（元/天）"
              description={
                <span aria-live="polite">
                  {rentPeriod
                    ? `本周期已住 ${rentPeriod.occupiedDays} 天（含退租当天），剩余 ${rentPeriod.remainingDays} 天`
                    : '暂未取得本周期天数'}
                </span>
              }
              rules={[
                amountRule(0.01),
                { required: true, message: '转日租必须填写独立日租金' },
              ]}
            >
              <Input
                className="field-input"

                inputMode="decimal"
                placeholder="不使用月租金折算"
              />
            </Form.Item>
          );
        }}
      </Form.Subscribe>
      <div className="grid grid-cols-2 items-start [&>*]:min-w-0 [overflow-wrap:anywhere]">
        {(['water', 'power'] as const).map((key) => {
          const water = key === 'water';
          const unit = water ? '吨' : '度';
          const record = history.data?.data[key];
          const description = !canView
            ? '当前账号无权查看上次读数'
            : history.isError
              ? '上次读数加载失败'
              : history.isPending
                ? '正在读取上次读数…'
                : record?.previousValue == null
                  ? '暂无上次读数'
                  : record.previousMonth
                    ? `上次读数 ${record.previousValue} ${unit}（${record.previousMonth}）`
                    : `表计初值 ${record.previousValue} ${unit}`;
          return (
            <CheckoutMeterField
              key={key}
              meterType={water ? 'WATER' : 'POWER'}
              description={description}
            />
          );
        })}
      </div>
      {canView && history.isError && (
        <Button
          size="small"
          type="button"
          onClick={() => void history.refetch()}
        >
          重新读取水电读数
        </Button>
      )}
      <CheckoutKeyCountField leaseId={leaseId} />
      <CheckoutInspectionFeeFields>
        <Form.Array
          name="extraFees"
          renderAdd={() => (
            <Button size="small" type="button">
              添加其他费用
            </Button>
          )}
          renderHeader={({ index }, { remove }) => (
            <div className="flex items-center justify-between">
              其他费用 {index + 1}
              <Button
                size="small"
                color="danger"
                fill="solid"
                type="button"
                onClick={() => remove(index)}
              >
                删除费用
              </Button>
            </div>
          )}
        >
          {(fields) =>
            fields.map(({ key, index }) => (
              <Fragment key={key}>
                <Form.Item
                  name={[index, 'name']}
                  label="费用名称"
                  rules={[{ required: true, whitespace: true }]}
                >
                  <Input className="field-input" maxLength={50} />
                </Form.Item>
                <Form.Item
                  name={[index, 'amount']}
                  label="金额（元）"
                  rules={[{ required: true }, amountRule(0.01)]}
                >
                  <Input className="field-input" inputMode="decimal" />
                </Form.Item>
                <Form.Item name={[index, 'note']} label="费用说明">
                  <TextArea
                    className="field-textarea"
                    rows={2}
                    maxLength={500}
                  />
                </Form.Item>
              </Fragment>
            ))
          }
        </Form.Array>
      </CheckoutInspectionFeeFields>
    </>
  );
}

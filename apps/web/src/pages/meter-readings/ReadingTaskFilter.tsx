import Selector from '../../components/Selector';
import Form from '../../components/Form';
import CompactTaskOverlay from '../../components/CompactTaskOverlay';
import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button } from 'antd-mobile';
import { useState } from 'react';

const quickFilters = [
  { label: '三天', days: 3 },
  { label: '五天', days: 5 },
  { label: '七天', days: 7 },
];
const MAX_UPCOMING_DAYS = 365;

interface CustomDaysForm {
  days: string;
}

/** 提供常用抄表时间窗口，并允许在弹层中自定义天数。 */
export default function ReadingTaskFilter({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [form] = Form.useForm();
  const isCustom = !quickFilters.some((filter) => filter.days === value);
  const close = () => setVisible(false);
  const open = () => {
    form.setFieldsValue({ days: String(value) });
    setVisible(true);
  };
  const submit = (values: CustomDaysForm) => {
    onChange(Number(values.days));
    close();
  };

  return (
    <>
      <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
        <Selector
          className="field-selector flex-1 [--selector-padding-inline:4px] lg:min-w-48"
          aria-label="未来几天到期"
          columns={3}
          value={isCustom ? [] : [value]}
          options={quickFilters.map(({ label, days }) => ({
            label,
            value: days,
          }))}
          onChange={([days]) => {
            if (days !== undefined) onChange(days);
          }}
        />
        <Button
          className="whitespace-nowrap"
          size="small"
          color={isCustom ? 'primary' : 'default'}
          aria-haspopup="dialog"
          aria-expanded={visible}
          onClick={open}
        >
          {isCustom ? `自定义（${value} 天）` : '自定义'}
        </Button>
      </div>
      <CompactTaskOverlay label="自定义天数" visible={visible} onClose={close}>
        <Form
          form={form}
          initialValues={{ days: String(value) }}
          onFinish={submit}
          footer={
            <Form.Submit size="small" color="primary">
              <CheckOutline aria-hidden="true" />
              确定
            </Form.Submit>
          }
        >
          <Form.Item
            name="days"
            label="未来天数"
            extra="0 表示仅查看已到期任务，可输入 0 至 365 天的整数。"
            rules={[
              { required: true, message: '请输入天数' },
              {
                validator: (_, days: string) => {
                  const value = Number(days);
                  if (
                    !Number.isInteger(value) ||
                    value < 0 ||
                    value > MAX_UPCOMING_DAYS
                  ) {
                    return Promise.reject(
                      new Error('请输入 0 至 365 之间的整数'),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input
              className="field-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_UPCOMING_DAYS}
              placeholder="请输入天数"
            />
          </Form.Item>
        </Form>
      </CompactTaskOverlay>
    </>
  );
}

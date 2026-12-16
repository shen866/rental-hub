import { useState } from 'react';
import { Button } from 'antd-mobile';
import { DownOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import Selector from './Selector';
import { businessToday } from '../lib/format';
import CompactTaskOverlay from './CompactTaskOverlay';

const monthsPerGroup = 4;

/**
 * 选择一个 YYYY-MM 格式的月份。每组显示连续四个月，初次打开时定位到当前值所在的分组。
 * 翻组只更改可见月份，点选后立即调用 onChange 并关闭。
 */
export default function MonthField({
  value,
  onChange,
  appearance = 'field',
  label = '选择月份',
}: {
  value?: string;
  onChange?: (value: string) => void;
  appearance?: 'field' | 'borderless';
  label?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [end, setEnd] = useState('');
  const businessMonth = businessToday().slice(0, 7);

  function open() {
    const current = dayjs(businessMonth + '-01');
    const selected = value ? dayjs(value + '-01') : current;
    const group = Math.floor(current.diff(selected, 'month') / monthsPerGroup);
    setEnd(current.subtract(group * monthsPerGroup, 'month').format('YYYY-MM'));
    setVisible(true);
  }

  const latest = dayjs((end || businessMonth) + '-01');
  return (
    <>
      <Button
        className="touch-action-button whitespace-nowrap"
        block={appearance === 'field'}
        fill={appearance === 'field' ? 'solid' : 'none'}
        size={appearance === 'field' ? 'middle' : 'small'}
        aria-label={value ? `${label}，当前 ${value}` : label}
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={open}
      >
        {value ? dayjs(value + '-01').format('YYYY 年 MM 月') : label}{' '}
        <DownOutline aria-hidden="true" />
      </Button>
      <CompactTaskOverlay
        visible={visible}
        label={label}
        onClose={() => setVisible(false)}
      >
        <div className="flex justify-between mb-2">
          <Button
            className="touch-action-button"
            size="small"
            fill="none"
            aria-label="前四个月"
            onClick={() =>
              setEnd(latest.subtract(monthsPerGroup, 'month').format('YYYY-MM'))
            }
          >
            <LeftOutline aria-hidden="true" />
          </Button>
          <Button
            className="touch-action-button"
            size="small"
            fill="none"
            aria-label="后四个月"
            onClick={() =>
              setEnd(latest.add(monthsPerGroup, 'month').format('YYYY-MM'))
            }
          >
            <RightOutline aria-hidden="true" />
          </Button>
        </div>
        <Selector
          className="field-selector"
          aria-label={label}
          columns={2}
          value={value ? [value] : []}
          options={Array.from({ length: monthsPerGroup }, (_, i) => {
            const option = latest.subtract(i, 'month');
            return {
              value: option.format('YYYY-MM'),
              label: option.format('YYYY 年 MM 月'),
            };
          })}
          onChange={([month]) => {
            if (month) onChange?.(month);
            setVisible(false);
          }}
        />
      </CompactTaskOverlay>
    </>
  );
}

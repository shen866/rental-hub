import { Button, Selector } from 'antd-mobile';
import { DownOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { useState } from 'react';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import styles from './BillMonthPicker.module.css';

const monthsPerGroup = 4;

/** 每次展示连续四个月，翻组只浏览月份，点选后才切换账单。 */
export default function BillMonthPicker({
  month,
  currentMonth,
  onSelect,
}: {
  month: string;
  currentMonth: string;
  onSelect: (month: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [end, setEnd] = useState(month);
  const selected = dayjs(month + '-01');
  const latest = dayjs(end + '-01');
  function open() {
    const current = dayjs(currentMonth + '-01');
    const group = Math.floor(current.diff(selected, 'month') / monthsPerGroup);
    setVisible(true);
    setEnd(current.subtract(group * monthsPerGroup, 'month').format('YYYY-MM'));
  }
  return (
    <>
      <Button
        fill="none"
        size="small"
        aria-label="选择账单月份"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={open}
      >
        {selected.format('YYYY 年 MM 月')} <DownOutline aria-hidden="true" />
      </Button>
      <ResponsivePopup
        formLayout
        visible={visible}
        label="选择账单月份"
        onClose={() => setVisible(false)}
      >
        <div className={styles.navigation}>
          <Button
            size="small"
            fill="none"
            aria-label="前四个月"
            onClick={() =>
              setEnd(latest.subtract(monthsPerGroup, 'month').format('YYYY-MM'))
            }
          >
            <LeftOutline />
          </Button>
          <Button
            size="small"
            fill="none"
            aria-label="后四个月"
            onClick={() =>
              setEnd(latest.add(monthsPerGroup, 'month').format('YYYY-MM'))
            }
          >
            <RightOutline />
          </Button>
        </div>
        <Selector
          aria-label="账单月份"
          columns={2}
          value={[month]}
          options={Array.from({ length: monthsPerGroup }, (_, i) => {
            const option = latest.subtract(i, 'month');
            return {
              value: option.format('YYYY-MM'),
              label: option.format('YYYY 年 MM 月'),
            };
          })}
          onChange={([value]) => {
            if (value) onSelect(value);
            setVisible(false);
          }}
        />
      </ResponsivePopup>
    </>
  );
}

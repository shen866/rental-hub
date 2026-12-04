import {
  cloneElement,
  useState,
  type ComponentProps,
  type ReactElement,
} from 'react';
import { Button, Calendar } from 'antd-mobile';
import { CalendarOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { businessToday } from '../lib/format';
import ResponsivePopup from './ResponsivePopup/ResponsivePopup';

/** 在日历中确认或清空某天后，回写 YYYY-MM-DD 字符串。 */
export default function DateField({
  value,
  onChange,
  placeholder = '请选择日期',
  minDate,
  maxDate,
  labelledBy,
  disabled,
  clearable = false,
}: {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  labelledBy?: string;
  disabled?: boolean;
  clearable?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<string>();
  const earliest = minDate || '1900-01-01';
  const latest = maxDate || '9999-12-31';
  const unavailable = disabled || earliest > latest;

  function open() {
    const initial = value || minDate || businessToday();
    setDraft(
      initial < earliest ? earliest : initial > latest ? latest : initial,
    );
    setVisible(true);
  }

  function select(date: string) {
    onChange?.(date);
    setVisible(false);
  }

  /** 日历单元格键盘操作与点击使用同一份日期边界判断。 */
  function renderDay(cell: ReactElement, { date }: { date: Date }) {
    const day = dayjs(date).format('YYYY-MM-DD');
    const selectable = day >= earliest && day <= latest;
    return cloneElement(cell as ReactElement<ComponentProps<'div'>>, {
      role: 'button',
      tabIndex: selectable ? 0 : -1,
      'aria-disabled': !selectable,
      'aria-label': day,
      'aria-pressed': day === draft,
      onKeyDown: (event) => {
        if (!selectable || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        event.currentTarget.click();
      },
    });
  }

  return (
    <>
      <button
        type="button"
        className="field-trigger"
        aria-labelledby={labelledBy}
        aria-expanded={visible}
        aria-label={value ? `选择日期，当前 ${value}` : placeholder}
        disabled={unavailable}
        onClick={open}
        aria-haspopup="dialog"
      >
        <span className="overflow-hidden whitespace-nowrap text-ellipsis">
          {value || placeholder}
        </span>
        <CalendarOutline aria-hidden="true" />
      </button>
      <ResponsivePopup
        formLayout
        visible={visible}
        label={placeholder}
        onClose={() => setVisible(false)}
        action={
          <Button
            size="small"
            color="primary"
            disabled={!draft}
            onClick={() => draft && select(draft)}
          >
            确定
          </Button>
        }
      >
        {draft && (
          <Calendar
            selectionMode="single"
            value={dayjs(draft).toDate()}
            min={dayjs(earliest).toDate()}
            max={dayjs(latest).toDate()}
            minPage={{
              year: dayjs(earliest).year(),
              month: dayjs(earliest).month() + 1,
            }}
            maxPage={{
              year: dayjs(latest).year(),
              month: dayjs(latest).month() + 1,
            }}
            allowClear={false}
            weekStartsOn="Monday"
            cellRender={renderDay}
            prevYearButton={
              <button
                type="button"
                className="border-0 bg-transparent text-primary"
                aria-label="上一年"
              >
                «
              </button>
            }
            prevMonthButton={
              <button
                type="button"
                className="border-0 bg-transparent text-primary"
                aria-label="上个月"
              >
                <LeftOutline aria-hidden="true" />
              </button>
            }
            nextMonthButton={
              <button
                type="button"
                className="border-0 bg-transparent text-primary"
                aria-label="下个月"
              >
                <RightOutline aria-hidden="true" />
              </button>
            }
            nextYearButton={
              <button
                type="button"
                className="border-0 bg-transparent text-primary"
                aria-label="下一年"
              >
                »
              </button>
            }
            onChange={(date) => {
              if (date) setDraft(dayjs(date).format('YYYY-MM-DD'));
            }}
          />
        )}
        {clearable && value && (
          <Button size="small" fill="none" onClick={() => select('')}>
            清除日期
          </Button>
        )}
      </ResponsivePopup>
    </>
  );
}

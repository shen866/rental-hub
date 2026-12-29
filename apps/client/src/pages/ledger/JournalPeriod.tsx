import { useState } from 'react';
import { Button, Drawer, Flex, FormItem, Grid } from '../../components/ui';
import { monthLabel, today } from '../../lib/today';

/** 先切换年份，选中月份后才发起查询。 */
export function JournalPeriod({
  value,
  disabled,
  choose,
}: {
  value: string;
  disabled: boolean;
  choose: (month: string) => void;
}) {
  const [year, setYear] = useState<number>();
  function select(period: string) {
    setYear(undefined);
    choose(period);
  }
  return (
    <>
      <FormItem label="经营账期">
        <Button
          appearance="soft"
          icon="Calendar"
          className="tw:w-full tw:tabular-nums"
          disabled={disabled}
          aria-label={'经营账期，' + monthLabel(value)}
          onClick={() =>
            setYear(
              /^[1-9]\d{3}-/.test(value)
                ? Number(value.slice(0, 4))
                : Number(today().slice(0, 4)),
            )
          }
        >
          {monthLabel(value)}
        </Button>
      </FormItem>
      {year !== undefined && (
        <Drawer title="选择经营账期" onClose={() => setYear(undefined)}>
          <Flex
            align="center"
            justify="space-between"
            gap="sm"
            className="tw:mb-md"
          >
            <Button
              appearance="link"
              disabled={year <= 1000}
              onClick={() => setYear(year - 1)}
            >
              上一年
            </Button>
            <strong>{year}年</strong>
            <Button
              appearance="link"
              disabled={year >= 9999}
              onClick={() => setYear(year + 1)}
            >
              下一年
            </Button>
          </Flex>
          <Grid columns={3}>
            {Array.from({ length: 12 }, (_, i) => {
              const month = year + '-' + String(i + 1).padStart(2, '0');
              return (
                <Button
                  key={month}
                  aria-pressed={month === value}
                  appearance={month === value ? 'primary' : 'soft'}
                  onClick={() => select(month)}
                >
                  {i + 1}月
                </Button>
              );
            })}
          </Grid>
          <Button
            appearance="link"
            className="tw:mt-md tw:w-full"
            onClick={() => select(today().slice(0, 7))}
          >
            回到本月
          </Button>
        </Drawer>
      )}
    </>
  );
}

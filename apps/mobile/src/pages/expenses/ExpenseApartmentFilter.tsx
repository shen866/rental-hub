import { CheckList, Popover } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import AsyncContent from '../../components/AsyncContent';
import { SearchBar } from '../../components/FieldControls';
import styles from '../ExpensesPage.module.css';

/** 就地搜索和选择公寓，选中后收起下拉面板。 */
export default function ExpenseApartmentFilter({
  options,
  value,
  onChange,
  loading,
  error,
  onRetry,
}: {
  options: { value: string; label: string }[];
  value?: string;
  onChange: (id?: string) => void;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const label = value
    ? (options.find((option) => option.value === value)?.label ?? '已选公寓')
    : '全部公寓';
  const matches = options.filter((option) =>
    option.label
      .toLocaleLowerCase()
      .includes(keyword.trim().toLocaleLowerCase()),
  );
  return (
    <Popover
      trigger="click"
      placement="bottom-start"
      visible={open}
      onVisibleChange={(next) => {
        setOpen(next);
        if (next) setKeyword('');
      }}
      content={
        <div className={styles.apartmentMenu}>
          <SearchBar
            aria-label="搜索公寓"
            placeholder="搜索公寓"
            value={keyword}
            onChange={setKeyword}
          />
          <div className={styles.apartmentOptions}>
            <AsyncContent loading={loading} error={error} onRetry={onRetry}>
              <CheckList
                value={[value ?? '']}
                onChange={([id]) => {
                  onChange(id ? String(id) : undefined);
                  setOpen(false);
                }}
              >
                <CheckList.Item value="">全部公寓</CheckList.Item>
                {matches.map((option) => (
                  <CheckList.Item key={option.value} value={option.value}>
                    {option.label}
                  </CheckList.Item>
                ))}
              </CheckList>
              {!matches.length && (
                <p>{keyword ? '没有匹配的公寓' : '暂无可选公寓'}</p>
              )}
            </AsyncContent>
          </div>
        </div>
      }
    >
      <button
        type="button"
        className={styles.apartmentTrigger}
        aria-label={`筛选公寓：${label}`}
        aria-expanded={open}
      >
        <span>{label}</span>
        <DownOutline aria-hidden="true" />
      </button>
    </Popover>
  );
}

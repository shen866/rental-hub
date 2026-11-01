import {
  Button,
  ErrorBlock,
  List,
  Popup,
  Radio,
  SearchBar,
  SpinLoading,
} from 'antd-mobile';
import { ApiError } from '@rental-hub/api-client';
import { useEffect, useId, useState } from 'react';
import { usePopupHistory } from '../hooks/usePopupHistory';
import { ListState } from './UI';
import './selection-popup.css';

export type SelectionOption = {
  value: string;
  title: string;
  description: string;
};

export default function SelectionPopup({
  open,
  title,
  value,
  options,
  total,
  keyword,
  loading,
  searching,
  error,
  searchPlaceholder,
  emptyText,
  onKeywordChange,
  onRetry,
  onConfirm,
  onClose,
  onAfterClose,
}: {
  open: boolean;
  title: string;
  value: string;
  options: SelectionOption[];
  total?: number;
  keyword: string;
  loading?: boolean;
  searching?: boolean;
  error?: unknown;
  searchPlaceholder: string;
  emptyText: string;
  onKeywordChange: (keyword: string) => void;
  onRetry: () => void;
  onConfirm: (value: string) => void;
  onClose: () => void;
  onAfterClose?: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const titleId = useId();
  const requestClose = usePopupHistory(open, title, onClose);
  const forbidden = error instanceof ApiError && error.status === 403;

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  const confirm = () => {
    onConfirm(draft);
    requestClose();
  };

  return (
    <Popup
      visible={open}
      onMaskClick={requestClose}
      bodyClassName="selection-popup-body"
      afterClose={onAfterClose}
    >
      <section
        className="selection-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="selection-popup-header">
          <h2 id={titleId}>{title}</h2>
          <Button fill="none" onClick={requestClose}>
            取消
          </Button>
        </header>
        <div className="selection-popup-search">
          <SearchBar
            className="soft-search-bar"
            placeholder={searchPlaceholder}
            value={keyword}
            onChange={onKeywordChange}
            onClear={() => onKeywordChange('')}
            icon={searching ? <SpinLoading color="primary" /> : undefined}
          />
        </div>
        <div className="selection-popup-options">
          {forbidden ? (
            <ErrorBlock
              status="default"
              title="没有候选数据查看权限"
              description="请联系管理员调整角色权限；当前表单内容已保留"
            />
          ) : (
            <ListState
              loading={loading}
              error={error}
              onRetry={onRetry}
              empty={!options.length}
              emptyText={emptyText}
            />
          )}
          {!loading && !error && options.length > 0 && (
            <div role="radiogroup" aria-label={`${title}候选`}>
              <Radio.Group
                value={draft}
                onChange={(nextValue) => setDraft(String(nextValue))}
              >
                <List>
                  {options.map((option) => (
                    <div
                      key={option.value}
                      className="selection-popup-option"
                      role="radio"
                      tabIndex={0}
                      aria-checked={draft === option.value}
                      aria-label={`${option.title}，${option.description}`}
                      onClick={() => setDraft(option.value)}
                      onKeyDown={(event) => {
                        if (event.key !== ' ') return;
                        event.preventDefault();
                        setDraft(option.value);
                      }}
                    >
                      <List.Item arrow={false}>
                        <Radio value={option.value} block>
                          <span className="selection-popup-option-content">
                            <strong>{option.title}</strong>
                            <small>{option.description}</small>
                          </span>
                        </Radio>
                      </List.Item>
                    </div>
                  ))}
                </List>
              </Radio.Group>
            </div>
          )}
          {total !== undefined && total > options.length && (
            <p className="selection-popup-summary" role="status">
              共 {total} 个候选，输入关键词可精确定位
            </p>
          )}
        </div>
        <footer className="selection-popup-footer">
          <Button
            className="selection-popup-clear"
            fill="none"
            disabled={!draft}
            onClick={() => setDraft('')}
          >
            清除
          </Button>
          <Button block color="primary" disabled={!draft} onClick={confirm}>
            确认选择
          </Button>
        </footer>
      </section>
    </Popup>
  );
}

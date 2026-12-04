import { DownOutline, CheckOutline } from 'antd-mobile-icons';
import {
  SearchBar,
  Button,
  CheckList,
  Collapse,
  Popover,
  Popup,
} from 'antd-mobile';
import { useId, useRef, useState, type ReactNode } from 'react';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import usePopoverFocus from '../../hooks/usePopoverFocus';
import AsyncContent from '../AsyncContent/AsyncContent';
import fieldStyles from '../../styles/fields.module.css';
import pickerControlStyles from '../picker.module.css';
import entityPickerStyles from './EntityPicker.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type EntityOption = {
  label: string;
  value: string;
  disabled?: boolean;
  description?: string;
};

/** 用紧凑入口打开可搜索的选择列表，兼容 Form 的数组值。 */
export default function EntityPicker<T extends EntityOption>({
  title,
  options,
  value = [],
  onChange,
  placeholder = '请选择',
  searchPlaceholder = `搜索${title}`,
  onSearch,
  groupLabel,
  selectedOption,
  listFooter,
  renderChoices,
  clearable = false,
  multiple = false,
  triggerVariant,
  loading = false,
  error,
  onRetry,
}: {
  title: string;
  options: T[];
  value?: string[];
  onChange?: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  onSearch?: (keyword: string) => void;
  groupLabel?: (option: EntityOption) => string;
  selectedOption?: EntityOption;
  listFooter?: ReactNode;
  renderChoices?: (items: T[], choose: (id: string) => void) => ReactNode;
  clearable?: boolean;
  multiple?: boolean;
  triggerVariant?: 'text';
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const desktop = useDesktopLayout();
  const [visible, setVisible] = useState(false);
  const { panel, anchor } = usePopoverFocus(visible && desktop);
  const [keyword, setKeyword] = useState('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const titleId = useId();
  const optionsRef = useRef<HTMLDivElement>(null);
  const selected =
    options.find((option) => option.value === value[0]) ??
    (selectedOption?.value === value[0] ? selectedOption : undefined);
  const triggerLabel = multiple
    ? value.length
      ? `已选 ${value.length} 项`
      : undefined
    : selected?.label;
  const filtered = onSearch
    ? options
    : options.filter((option) =>
        [option.label, option.description, groupLabel?.(option)]
          .join(' ')
          .toLocaleLowerCase()
          .includes(keyword.trim().toLocaleLowerCase()),
      );
  const groups = new Map<string, EntityOption[]>();
  if (groupLabel) {
    for (const option of filtered) {
      const label = groupLabel(option);
      const items = groups.get(label);
      if (items) items.push(option);
      else groups.set(label, [option]);
    }
  }
  const search = (next: string) => {
    setKeyword(next);
    if (optionsRef.current) optionsRef.current.scrollTop = 0;
    onSearch?.(next.trim());
  };
  function select(next: string[]) {
    onChange?.(next.filter(Boolean));
    if (!multiple) setVisible(false);
  }

  function choose(id: string) {
    if (!multiple) select([id]);
    else if (value.includes(id))
      select(value.filter((selected) => selected !== id));
    else select([...value, id]);
  }

  /** 所有分组使用同一份选中值，跨模块或搜索时保留已选项。 */
  function renderOptions(items: EntityOption[]) {
    if (desktop) {
      const choices =
        clearable && !multiple
          ? [{ value: '', label: placeholder }, ...items]
          : items;
      return choices.map((option) => {
        const checked = option.value
          ? value.includes(option.value)
          : !value.length;
        return (
          <label key={option.value} className={entityPickerStyles.option}>
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={multiple ? undefined : titleId}
              checked={checked}
              disabled={option.disabled}
              onClick={() => {
                if (!multiple) choose(option.value);
              }}
              onChange={() => {
                if (multiple) choose(option.value);
              }}
            />
            <span>
              {option.label}
              {option.description && <small>{option.description}</small>}
            </span>
          </label>
        );
      });
    }
    return (
      <CheckList
        multiple={multiple}
        value={clearable && !multiple && !value.length ? [''] : value}
        onChange={(next) => select(next.map(String))}
      >
        {clearable && !multiple && (
          <CheckList.Item value="">{placeholder}</CheckList.Item>
        )}
        {items.map((option) => (
          <CheckList.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            description={option.description}
          >
            {option.label}
          </CheckList.Item>
        ))}
      </CheckList>
    );
  }
  function changeVisibility(next: boolean) {
    if (next) {
      search('');
      setExpanded([]);
    }
    setVisible(next);
  }

  const trigger = (
    <button
      type="button"
      className={
        triggerVariant === 'text'
          ? fieldStyles.textTrigger
          : fieldStyles.fieldTriggerContent
      }
      aria-label={`${title}：${triggerLabel ?? placeholder}`}
      aria-expanded={visible}
      onClick={desktop ? undefined : () => changeVisibility(true)}
      aria-haspopup="dialog"
    >
      <span className={fieldStyles.fieldTriggerValue}>
        {triggerLabel ?? placeholder}
      </span>
      <DownOutline aria-hidden="true" />
    </button>
  );
  const content = (
    <div
      className={entityPickerStyles.entityPickerPanel}
      role={desktop ? undefined : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-labelledby={desktop ? undefined : titleId}
    >
      <h2 id={titleId} className={popupStyles.popupTitle}>
        {title}
      </h2>
      <SearchBar
        className={fieldStyles.fieldSearch}
        placeholder={searchPlaceholder}
        value={keyword}
        onChange={search}
      />
      <div ref={optionsRef} className={entityPickerStyles.entityPickerOptions}>
        <AsyncContent loading={loading} error={error} onRetry={onRetry}>
          {renderChoices ? (
            renderChoices(filtered, choose)
          ) : groupLabel && desktop ? (
            [...groups].map(([label, items]) => (
              <details
                key={label}
                open={Boolean(keyword.trim()) || expanded.includes(label)}
                onToggle={(event) => {
                  if (keyword.trim()) return;
                  const open = event.currentTarget.open;
                  setExpanded((current) =>
                    open
                      ? current.includes(label)
                        ? current
                        : [...current, label]
                      : current.filter((key) => key !== label),
                  );
                }}
              >
                <summary className={entityPickerStyles.groupTitle}>
                  {label}
                </summary>
                {renderOptions(items)}
              </details>
            ))
          ) : groupLabel ? (
            <Collapse
              activeKey={keyword.trim() ? [...groups.keys()] : expanded}
              onChange={setExpanded}
            >
              {[...groups].map(([label, items]) => (
                <Collapse.Panel key={label} title={label}>
                  {renderOptions(items)}
                </Collapse.Panel>
              ))}
            </Collapse>
          ) : (
            renderOptions(filtered)
          )}
          {!filtered.length && (
            <p
              className={`${layoutStyles.emptyHint} ${entityPickerStyles.pickerEmpty}`}
            >
              {keyword ? '没有匹配的选项' : '暂无可选项'}
            </p>
          )}
        </AsyncContent>
        {listFooter}
      </div>
      {multiple && (
        <Button
          size="middle"
          block
          color="primary"
          onClick={() => setVisible(false)}
        >
          <CheckOutline aria-hidden="true" />
          完成（已选 {value.length} 项）
        </Button>
      )}
    </div>
  );

  if (desktop)
    return (
      <Popover
        trigger="click"
        placement="bottom-start"
        visible={visible}
        onVisibleChange={changeVisibility}
        destroyOnHide
        className={pickerControlStyles.popover}
        content={
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label={title}
            className={pickerControlStyles.panel}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                changeVisibility(false);
              }
            }}
          >
            {content}
          </div>
        }
      >
        <span
          ref={anchor}
          className={`${pickerControlStyles.trigger} ${triggerVariant === 'text' ? pickerControlStyles.compact : entityPickerStyles.anchor}`}
        >
          {trigger}
        </span>
      </Popover>
    );
  return (
    <>
      {trigger}
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
        destroyOnClose
      >
        {content}
      </Popup>
    </>
  );
}

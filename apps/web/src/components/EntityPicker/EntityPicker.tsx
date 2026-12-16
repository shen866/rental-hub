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
import OverlayHeader from '../ResponsiveOverlay/OverlayHeader';
import AsyncContent from '../AsyncContent/AsyncContent';

type EntityOption = {
  label: string;
  searchText?: string | null;
  value: string;
  disabled?: boolean;
  description?: string;
};

/**
 * 在桌面浮层或移动端底部弹层中展示可搜索的单选或多选列表。
 * value 和 onChange 均使用标识数组。单选后关闭，多选在每次切换时回写并保留已选项。
 * 默认筛选传入的 options。提供 onSearch 时，由调用方按搜索词更新 options，并可用 selectedOption 补充当前单选项的标签。
 */
export default function EntityPicker<T extends EntityOption>({
  title,
  options,
  value = [],
  onChange,
  placeholder = '请选择',
  searchPlaceholder = `搜索${title}`,
  onSearch,
  onVisibilityChange,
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
  onVisibilityChange?: (visible: boolean) => void;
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
  const groupName = useId();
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
        [
          option.label,
          option.description,
          option.searchText,
          groupLabel?.(option),
        ]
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
    if (!multiple) changeVisibility(false);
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
          <label
            key={option.value}
            className="flex items-center gap-2 min-h-11 [&_small]:block [&_small]:text-muted"
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={multiple ? undefined : groupName}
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
    onVisibilityChange?.(next);
  }

  const trigger = (
    <button
      type="button"
      className={
        triggerVariant === 'text'
          ? 'field-trigger [:root_&]:w-auto [:root_&]:border-0 [:root_&]:bg-transparent [:root_&]:text-primary'
          : 'field-trigger'
      }
      aria-label={`${title}：${triggerLabel ?? placeholder}`}
      aria-expanded={visible}
      onClick={desktop ? undefined : () => changeVisibility(true)}
      aria-haspopup="dialog"
    >
      <span className="overflow-hidden whitespace-nowrap text-ellipsis">
        {triggerLabel ?? placeholder}
      </span>
      <DownOutline aria-hidden="true" />
    </button>
  );
  const content = (
    <div
      className="flex flex-col h-full [padding:0_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]
        lg:h-[min(50dvh,440px)]"
      role={desktop ? undefined : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? undefined : title}
    >
      <OverlayHeader
        title={title}
        onClose={() => changeVisibility(false)}
        className="mb-2"
      />
      <SearchBar
        className="field-search"
        placeholder={searchPlaceholder}
        value={keyword}
        onChange={search}
      />
      <div
        ref={optionsRef}
        className="flex-1 min-h-0 overflow-y-auto mt-3 [--font-size:var(--text-secondary)] [--padding-left:0]
          [--padding-right:0] [--padding-top:10px] [--padding-bottom:10px]"
      >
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
                <summary className="py-2 cursor-pointer">{label}</summary>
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
            <p className="supporting-text py-5 px-0">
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
          onClick={() => changeVisibility(false)}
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
        className="[&&]:[--background:var(--surface)] [&&]:[--content-padding:0]"
        content={
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label={title}
            className="w-[min(360px,calc(100vw_-_32px))] max-h-[min(50dvh,440px)] overflow-y-auto overscroll-contain [outline:none]"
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
          className={`inline-grid min-w-0 max-w-full ${triggerVariant === 'text' ? 'me-[var(--field-trigger-text-margin-inline-end,0)]' : 'w-full'}`}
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
        onMaskClick={() => changeVisibility(false)}
        onClose={() => changeVisibility(false)}
        bodyClassName="bottom-sheet sheet-detail"
        destroyOnClose
      >
        {content}
      </Popup>
    </>
  );
}

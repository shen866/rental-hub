import { cloneElement } from 'react';
import {
  AddOutline,
  AppOutline,
  BankcardOutline,
  BellOutline,
  BillOutline,
  CalendarOutline,
  CheckOutline,
  ClockCircleOutline,
  CloseOutline,
  DownOutline,
  EditSOutline,
  EyeOutline,
  EyeInvisibleOutline,
  ExclamationCircleOutline,
  FileOutline,
  FolderOutline,
  HistogramOutline,
  KeyOutline,
  LeftOutline,
  LocationOutline,
  LoopOutline,
  MailOutline,
  PhonebookOutline,
  ReceiptOutline,
  RightOutline,
  SetOutline,
  TeamOutline,
  UnorderedListOutline,
  UploadOutline,
  UserCircleOutline,
  UserOutline,
} from 'antd-mobile-icons';

const registry = {
  Recruit: 'M3 10v5h5l12 5V4L8 10zM8 10v5l2 6H6l-2-6',
  Home: 'M2 11 12 3l10 8M5 9v12h14V9M10 21v-7h4v7',
  Building:
    'M3 21h18M5 21V3h10v18m0-13h4v13M8 7h1m2 0h1m-4 4h1m2 0h1m-4 4h1m2 0h1',
  Layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  Door: 'M3 21h18M6 21V3h12v18m-4-9h1',
  Manage: 'M3 6h4m4 0h10M7 4h4v4H7zM3 17h11m4 0h3m-7-2h4v4h-4z',
  Landlord: 'M4 21V3h16v18zM8 17h8M7 11l5-4 5 4m-8-1v3h6v-3',
  Config: 'M3 12l9-8 9 8M6 10v10h12V10m-9 4h6m-4-2v4',
  PersonAdd:
    'M14 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0M2 21a7 7 0 0 1 12-5m4-2v8m-4-4h8',
  Visit: 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  Book: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4zM9 10l2 2 4-4',
  Sign: 'M4 4h9M4 9h6M4 14h3M4 20h16M10 16l1-4 8-8 3 3-8 8zM17 6l3 3',
  Swap: 'M3 7h17l-4-4M21 17H4l4 4',
  Logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5',
  PlanExit: 'M3 5h17v6M3 5v15h9M3 9h17M7 3v4m9-4v4m-4 10h10l-4-4m4 4-4 4',
  End: 'M14 21H4V3h15v9M8 8h7m-7 4h4m4 4 5 5m0-5-5 5',
  Terms: 'M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15',
  Picture: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.1',
  History: 'M4 5v5h5M4 10a8.5 8.5 0 1 1 1 7M12 7v6l3 2',
  Charge:
    'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M8.7 7.3 12 11l3.3-3.7M8.7 11h6.6m-6.6 3h6.6M12 11v6',
  Send: 'M21 3 3 10.5l7.5 3L14 21zM10.5 13.5 21 3',
  Extra: 'M13 21H4V3h16v9M8 8h8m-8 4h4m5 3v7m-3.5-3.5h7',
  Meter: 'M3 18a10 10 0 1 1 18 0zM12 15l4-6M6 13h1m5-7v1m5 6h1',
  Wrench:
    'M21 6a6 6 0 0 1-7 8L7 21a2.8 2.8 0 0 1-4-4l7-7a6 6 0 0 1 8-7l-4 4 3 3z',
  Tasks: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 12l1 1 2-2m3 1h2m-8 5 1 1 2-2m3 1h2',
  Lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  Role: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8 11l3 3 5-6',
  Reset: 'M5 4v6h6M5 10a8 8 0 1 1 1 8',
  Cancel: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12',
  Trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  NewBuilding:
    'M3 21h9M5 21V3h12v9M8 7h1m3 0h1m-5 4h1m3 0h1m-5 4h1m9-1v8m-4-4h8',
  NewDoor: 'M3 21h9M6 21V3h12v8m-5 1h1m4 2v8m-4-4h8',
  Handover: 'M8 4H4v17h16V4h-4M8 3h8v4H8zM8 14l3 3 5-6',
  MeterLog: 'M4 3h16v18H4zM7 12a5 5 0 0 1 10 0H7m5 0 2-3M8 17h8',
  Outgo: 'M3 6h16v14H3zM3 6l13-4v4M21 11h-7v5h7z',
  NewOutgo: 'M3 7h17v5M3 7v13h9M3 7l13-4v4m2 7v8m-4-4h8',
  Flow: 'M4 19V4l-3 3m3-3 3 3m6 13h8M13 15h5M13 10h8M13 5h5M9 11v9l-3-3m3 3 3-3',
  Tag: 'M3 3h9l10 10-9 9L3 12zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',

  App: AppOutline,
  Bill: BillOutline,
  File: FileOutline,
  Filter: (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    >
      <path d="M2 6h4m4 0h8M2 14h8m4 0h4" />
      <circle cx="8" cy="6" r="2" />
      <circle cx="12" cy="14" r="2" />
    </svg>
  ),
  UserCircle: UserCircleOutline,
  Team: TeamOutline,
  Mail: MailOutline,
  Upload: UploadOutline,
  Key: KeyOutline,
  Loop: LoopOutline,
  Receipt: ReceiptOutline,
  Bankcard: BankcardOutline,
  ExclamationCircle: ExclamationCircleOutline,
  Histogram: HistogramOutline,
  Set: SetOutline,
  Add: AddOutline,
  EditS: EditSOutline,
  Check: CheckOutline,
  ClockCircle: ClockCircleOutline,
  Calendar: CalendarOutline,
  UnorderedList: UnorderedListOutline,
  Eye: EyeOutline,
  EyeOff: EyeInvisibleOutline,
  User: UserOutline,
  Bell: BellOutline,
  Close: CloseOutline,
  Left: LeftOutline,
  Right: RightOutline,
  Down: DownOutline,
  Folder: FolderOutline,
  Phonebook: PhonebookOutline,
  Location: LocationOutline,
  Tiles: (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      {[1, 11].flatMap((x) =>
        [1, 11].map((y) => (
          <rect key={x + '-' + y} x={x} y={y} width="7.5" height="7.5" rx="2" />
        )),
      )}
    </svg>
  ),
  Grid: (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden
    >
      {[2, 8, 14].map((y) => (
        <g key={y}>
          <rect y={y + 1} width="3" height="2" rx="1" />
          {[5, 10.5, 16].map((x) => (
            <rect key={x} x={x} y={y} width="4" height="4" rx="1" />
          ))}
        </g>
      ))}
    </svg>
  ),
  Switch: (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h14l-4-4M17 14H3l4 4" />
    </svg>
  ),
};
export type IconName = keyof typeof registry;
/**
 * 图标。文字旁标识功能模块。
 * 用 name 选择图标，size 调整尺寸。独立操作请用带 label 的 Button。
 * 业务图标与导航共用原型线宽，尺寸由使用位置指定。
 *
 * @example
 * ```tsx
 * <Icon name="Home" size={20} />
 * ```
 */
export function Icon({
  name,
  size,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const glyph = registry[name];
  if (typeof glyph === 'function') {
    const Glyph = glyph;
    return (
      <Glyph
        className={className}
        aria-hidden
        style={{ fontSize: size ?? 21 }}
      />
    );
  }
  if (typeof glyph !== 'string')
    return cloneElement(glyph, {
      className,
      ...(size === undefined ? {} : { width: size, height: size }),
    });
  return (
    <svg
      className={className}
      width={size ?? 21}
      height={size ?? 21}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={glyph} />
    </svg>
  );
}

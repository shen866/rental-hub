/* RentalHub.html 中的业务图标与品牌图形。 */
import {
  AppOutline,
  BillOutline,
  FileOutline,
  UserCircleOutline,
  TeamOutline,
  MailOutline,
  UploadOutline,
  KeyOutline,
  LoopOutline,
  ReceiptOutline,
  BankcardOutline,
  ExclamationCircleOutline,
  HistogramOutline,
  SetOutline,
  AddOutline,
  EditSOutline,
  CheckOutline,
  ClockCircleOutline,
  CalendarOutline,
  UnorderedListOutline,
  UserOutline,
  BellOutline,
  CloseOutline,
  LeftOutline,
  RightOutline,
  DownOutline,
  FolderOutline,
  PhonebookOutline,
  LocationOutline,
} from 'antd-mobile-icons';
export const iconLabels = {
  App: '工作台',
  Bill: '账单',
  Recruit: '招租',
  Home: '房源',
  File: '租约',
  UserCircle: '个人账号',
  Building: '公寓',
  Layers: '公寓组合',
  Door: '房间',
  Manage: '房间管理',
  Landlord: '拿房合同',
  Config: '公寓配置',
  Team: '成员与岗位',
  PersonAdd: '邀请成员',
  Mail: '加入公寓',
  Upload: '数据迁移',
  Visit: '带看',
  VisitEdit: '修改带看',
  Book: '预订',
  BookEdit: '修改预订',
  Sign: '签约',
  Key: '办理入住',
  Swap: '换房',
  Loop: '续租',
  PlanExit: '预约退房',
  Receipt: '退房结算',
  End: '终止租约',
  Terms: '合同条款',
  Picture: '合同影像',
  History: '办理记录',
  Charge: '登记收款',
  Send: '发送账单',
  Extra: '临时收费',
  Bankcard: '押金',
  Meter: '水电抄表',
  Wrench: '工单维修',
  Tasks: '待办任务',
  ExclamationCircle: '出账异常',
  Histogram: '经营明细',
  Lock: '账号安全',
  Role: '岗位权限',
  Set: '系统管理',
  Reset: '重置数据',
  Add: '新增',
  EditS: '编辑',
  Cancel: '取消',
  Check: '完成',
  ClockCircle: '时间',
  Calendar: '日历',
  UnorderedList: '列表',
  User: '人员',
  Bell: '提醒',
  Trash: '删除',
  Close: '关闭',
  Left: '返回',
  Right: '进入',
  Down: '展开',
  Folder: '文件夹',
  NewBuilding: '新建公寓',
  NewDoor: '新增房间',
  Handover: '交接结算单',
  MeterLog: '抄表记录',
  Outgo: '支出管理',
  NewOutgo: '登记支出',
  Flow: '收支流水',
  Tag: '费用类型',
  Phonebook: '租客与房东',
  Location: '地址',
} as const;
const paths = {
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
  VisitEdit:
    'M2 12Q10 0 20 9M2 12q4 6 9 6M13 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M14 21l1-3 6-6 2 2-6 6z',
  Book: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4zM9 10l2 2 4-4',
  BookEdit: 'M6 20V3h12v6M6 20l5-4m2 5 1-4 6-6 3 3-6 6z',
  Sign: 'M4 4h9M4 9h6M4 14h3M4 20h16M10 16l1-4 8-8 3 3-8 8zM17 6l3 3',
  Swap: 'M3 7h17l-4-4M21 17H4l4 4',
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
};
const symbols = {
  App: AppOutline,
  Bill: BillOutline,
  File: FileOutline,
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
  User: UserOutline,
  Bell: BellOutline,
  Close: CloseOutline,
  Left: LeftOutline,
  Right: RightOutline,
  Down: DownOutline,
  Folder: FolderOutline,
  Phonebook: PhonebookOutline,
  Location: LocationOutline,
};
export type IconName =
  keyof typeof paths | keyof typeof symbols | 'Tiles' | 'Grid' | 'Switch';
/** 业务图标与导航共用原型线宽，尺寸由使用位置指定。 */
export function Icon({ name, size = 21 }: { name: IconName; size?: number }) {
  if (name === 'Tiles')
    return (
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
            <rect
              key={x + '-' + y}
              x={x}
              y={y}
              width="7.5"
              height="7.5"
              rx="2"
            />
          )),
        )}
      </svg>
    );
  if (name === 'Grid')
    return (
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
    );
  if (name === 'Switch')
    return (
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
    );
  if (name in symbols) {
    const Glyph = symbols[name as keyof typeof symbols];
    return <Glyph aria-hidden fontSize={size} />;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name as keyof typeof paths]} />
    </svg>
  );
}
export const logo = (
  <svg width="36" height="36" viewBox="0 0 36 36">
    <rect width="36" height="36" rx="11" fill="var(--brand)" />
    <path d="M8 26V13l10-6 10 6v13h-6V16l-4-2.4-4 2.4v10z" fill="#fff" />
    <path d="M16 26v-7h4v7" fill="#95dfff" />
  </svg>
);
export const plan = (
  <svg
    className="plan"
    aria-hidden
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 260 200"
    fill="none"
  >
    <g transform="rotate(-18 160 96)" stroke="white" strokeLinecap="square">
      <g opacity=".17" strokeWidth="2">
        <path d="M43 12h196v147h-78v27H94v-27H43z" />
        <path d="M43 79h42m20 0h22V12m0 67h36m20 0h56M97 79v45m0 20v15m30-80v31h57m20 0h35m-78 0v49" />
        <path d="M47 16h76m8 0h104m0 4v55M47 83v72h46" />
      </g>
      <g opacity=".12" strokeWidth="1">
        <path d="M85 79V59a20 20 0 0 1 20 20m58 0V59a20 20 0 0 1 20 20m1 31V90a20 20 0 0 1 20 20M97 124h20a20 20 0 0 1-20 20" />
        <path d="M51 20h34v42H51zm0 10h34m-30-7h11v4H55zm14 0h12v4H69zM207 20h24v48h-24zm0 10h24M102 161h51m-51 5h51m-51 5h51m-51 5h51" />
        <path d="M32 12v147m-4-147h8m-8 67h8m-8 80h8M43 2h196m-196-4v8m84-8v8m112-8v8" />
      </g>
    </g>
  </svg>
);

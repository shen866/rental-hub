import {
  billBillingMonth,
  billName,
  BillStatus,
  type LeaseBillGroupDto,
  type BillingPeriodDto,
} from '@rental-hub/api-client';
import { formatDate, formatMoney } from '../../lib/format';

/** 按账期从早到晚列出可收项目，末尾汇总当前分享范围的待付金额和最早截止日。 */
function buildBillStatement(statement: LeaseBillGroupDto | BillingPeriodDto) {
  const isPeriod = 'billingMonth' in statement;
  const bills = isPeriod ? statement.bills : statement.unsettled;
  const room = bills[0]?.lease?.room;
  const apartment = isPeriod ? room?.apartment?.name : statement.apartmentName;
  const roomNo = isPeriod ? room?.roomNo : statement.roomNo;
  const total = isPeriod
    ? statement.collectibleAmount
    : statement.collectibleRemaining;
  let earliestDueDate = isPeriod ? null : statement.earliestDueDate;
  const itemsByMonth = new Map<string, { name: string; amount: string }[]>();
  for (const bill of bills) {
    if (
      isPeriod &&
      (!bill.totalAmount ||
        bill.totalAmount < 0 ||
        !['UNPAID', 'PARTIAL', 'WRITTEN_OFF'].includes(bill.status))
    )
      continue;
    const remaining =
      (bill.confirmedAmount ?? bill.totalAmount ?? 0) - bill.paidAmount;
    if (bill.status === BillStatus.PENDING || remaining <= 0) continue;

    if (
      isPeriod &&
      bill.dueDate &&
      (!earliestDueDate || bill.dueDate < earliestDueDate)
    )
      earliestDueDate = bill.dueDate;
    const month = billBillingMonth(bill);
    const item = { name: billName(bill), amount: formatMoney(remaining) };
    const items = itemsByMonth.get(month);
    if (items) items.push(item);
    else itemsByMonth.set(month, [item]);
  }

  const months = [...itemsByMonth].sort(([a], [b]) => a.localeCompare(b));
  const sections = months.map(([month, items]) => ({
    month: `${month.slice(0, 4)}年${Number(month.slice(5))}月`,
    items,
  }));
  return {
    sections,
    apartment,
    roomNo,
    total: formatMoney(total),
    deadline: earliestDueDate ? formatDate(earliestDueDate) : '',
  };
}

/** 根据实际字宽换行，保留完整的房间名、费用名及金额。 */
function wrapImageText(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
) {
  if (ctx.measureText(text).width <= width) return [text];
  const lines: string[] = [];
  let line = '';
  for (const char of text) {
    if (line && ctx.measureText(line + char).width > width) {
      lines.push(line);
      line = '';
    }
    line += char;
  }
  lines.push(line);
  return lines;
}

/** 在本地生成整张 PNG，按排版后的行数确定图片高度。 */
export async function createBillImage(
  statement: LeaseBillGroupDto | BillingPeriodDto,
) {
  const { sections, apartment, roomNo, total, deadline } =
    buildBillStatement(statement);
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建账单图片');

  const margin = 54;
  const right = canvas.width - margin;
  const width = right - margin;
  const numericFont = 'ui-monospace, "SFMono-Regular", Consolas, monospace';
  const headingFont = 'bold 46px sans-serif';
  const itemFont = '30px sans-serif';
  const title = apartment || '租赁账单';
  ctx.font = headingFont;
  const headingLines = wrapImageText(ctx, title, width);
  ctx.font = itemFont;
  const subtitle = [roomNo && `房号 ${roomNo}`, '待付账单']
    .filter(Boolean)
    .join('   /   ');
  const subtitleLines = wrapImageText(ctx, subtitle, width);
  const groups = sections.map(({ month, items }) => ({
    month,
    items: items.map(({ name, amount }) => {
      ctx.font = `30px ${numericFont}`;
      const nameWidth = width - ctx.measureText(amount).width - 28;
      ctx.font = itemFont;
      return {
        lines: wrapImageText(ctx, name, Math.max(60, nameWidth)),
        amount,
      };
    }),
  }));

  const headerHeight =
    54 + headingLines.length * 62 + subtitleLines.length * 42 + 24;
  const bodyHeight = groups.reduce(
    (height, group) =>
      height +
      66 +
      group.items.reduce((h, item) => h + item.lines.length * 44 + 6, 0),
    0,
  );
  canvas.height = headerHeight + 70 + bodyHeight + 136 + (deadline ? 48 : 0);
  ctx.fillStyle = '#faf8f1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';
  const ink = '#24231f';
  const muted = '#605e55';
  function print(
    text: string,
    x: number,
    y: number,
    font: string,
    align: CanvasTextAlign = 'left',
    color = ink,
  ) {
    if (!ctx) return;
    ctx.font = font;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  function rule(y: number) {
    if (!ctx) return;
    ctx.strokeStyle = '#858277';
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }
  let y = 54;
  for (const line of headingLines) {
    print(line, canvas.width / 2, y, headingFont, 'center');
    y += 62;
  }
  for (const line of subtitleLines) {
    print(line, canvas.width / 2, y, itemFont, 'center', muted);
    y += 42;
  }
  y += 24;
  rule(y);
  print('费用项目', margin, y + 20, '26px sans-serif', 'left', muted);
  print('待付金额', right, y + 20, '26px sans-serif', 'right', muted);
  y += 70;
  for (const group of groups) {
    print(group.month, margin, y + 12, 'bold 30px sans-serif');
    y += 66;
    for (const item of group.items) {
      print(item.amount, right, y, `30px ${numericFont}`, 'right');
      for (const line of item.lines) {
        print(line, margin, y, itemFont);
        y += 44;
      }
      y += 6;
    }
  }
  rule(y + 16);
  print('待付合计', margin, y + 48, 'bold 36px sans-serif');
  print(total, right, y + 42, `bold 44px ${numericFont}`, 'right');
  if (deadline) {
    print('付款截止日期', margin, y + 110, '26px sans-serif', 'left', muted);
    print(deadline, right, y + 108, `28px ${numericFont}`, 'right', muted);
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('无法生成 PNG'))),
      'image/png',
    ),
  );
  const filename = [
    apartment,
    roomNo,
    sections.length === 1 && sections[0].month,
    '账单',
  ]
    .filter(Boolean)
    .join(' ');
  return new File([blob], `${filename.replace(/[\\/:*?"<>|]/g, '-')}.png`, {
    type: blob.type,
  });
}

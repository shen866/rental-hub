import { mockApartment } from './apartment-session.mjs';
/** 无网络浏览器回归。用正式构建和合成工作簿驱动页面，所有 HTTP 请求均在浏览器内拦截。 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { recognize } from '../../api/dist/modules/imports/smart/reader.js';
import { decideReview } from '../../api/dist/modules/imports/smart/decision.js';
import { applyReview } from '../../api/dist/modules/imports/smart/regions.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const XLSX = createRequire(new URL('../../api/package.json', import.meta.url))(
  'xlsx',
);
const book = XLSX.utils.book_new();
const sheet = XLSX.utils.aoa_to_sheet([
  ['合成租约'],
  ['房号', '租客', '租金'],
  ...Array.from({ length: 980 }, (_, i) => [
    String(i + 1).padStart(3, '0'),
    '模拟甲',
    2000,
  ]),
]);
sheet['!merges'] = [XLSX.utils.decode_range('A1:C1')];
XLSX.utils.book_append_sheet(book, sheet, '租约');
XLSX.utils.book_append_sheet(
  book,
  XLSX.utils.aoa_to_sheet([['附件'], [0]]),
  '附件',
);
const original = await recognize(
  XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [375, 1280]) {
    const smart = structuredClone(original),
      events = [],
      errors = [];
    let ready = false;
    let submitted;
    const user = {
      initialized: true,
      id: 'test',
      username: '合成账号',
    };
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(4000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((u) => {
      localStorage.setItem('token', 'mock');
      localStorage.setItem('user', JSON.stringify(u));
    }, user);
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (url.origin !== 'http://fixture.test') return route.abort();
      if (path.startsWith('/api/')) {
        if (path.endsWith('/confirm')) {
          submitted = url.searchParams.get('revision');
          return route.fulfill({ json: { data: {} } });
        }
        if (path.endsWith('/review')) {
          const action = req.postDataJSON();
          events.push(action);
          if (action.action === 'links') smart.confirmedLinks = 'confirmed';
          else applyReview(smart, action);
        }
        const { rows, issues } = decideReview(smart);
        const batch = {
          id: 'test',
          status: 'PENDING',
          fileName: '合成测试',
          rows,
          totalRows: 980,
          failedRows: 0,
          errors: [],
          warnings: [],
          updatedAt: new Date(1700000000000 + events.length).toISOString(),
          leaseStatusCounts: {},
          workbookReview: {
            digest: 'test',
            sheets: [],
            mapping: [],
            issues: ready
              ? smart.confirmedLinks
                ? []
                : ['请核对公寓、房间、租客及账单关联']
              : issues,
            smart,
          },
        };
        return route.fulfill({
          json: { data: path.includes('/batches/test') ? batch : user },
        });
      }
      const file = path.startsWith('/assets/') ? path : '/index.html';
      return route.fulfill({
        body: readFileSync(new URL('../dist' + file, import.meta.url)),
        contentType: file.endsWith('.js')
          ? 'text/javascript'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/html',
      });
    });
    await mockApartment(page);
    await page.goto(
      'http://fixture.test/a/fixture/manage/imports/migration/test',
    );
    const button = (name) => page.getByRole('button', { name }).first();
    await button(/查看原表/)
      .click()
      .catch(async (e) => {
        console.error(errors, await page.locator('body').innerText());
        throw e;
      });
    await page.locator('table').first().waitFor();
    assert.equal(await page.locator('table tbody tr').count(), 25);
    assert.equal(await page.locator('td[colspan="3"]').count(), 1);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await button('下一页').click();
    await page.getByText('26–50 / 982 行').waitFor();
    await button(/A2 → A3/).click();
    assert.ok((await page.locator('td[data-focus=true]').count()) >= 2);
    await button(/同表头映射/).click();
    await page
      .getByText(/已操作 1 次/)
      .first()
      .waitFor();
    assert.equal(events[0].bulk, true);
    await button('排除本条记录').click();
    await button('恢复记录').waitFor();
    await button('恢复记录').click();
    await button('排除本条记录').waitFor();
    assert.deepEqual(
      events.slice(1).map((e) => e.action),
      ['excludeRecord', 'excludeRecord'],
    );
    await page
      .getByRole('combobox', { name: '工作表' })
      .first()
      .selectOption('1');
    await page.getByRole('table', { name: '附件原表' }).waitFor();
    // 独立模拟服务端已完成业务校验的批次，只验证按钮、对话框和版本传递。
    ready = true;
    await page.reload();
    await button('确认迁入').waitFor();
    assert.ok(await button('确认迁入').isDisabled());
    await button(/查看原表/).click();
    await button('确认以上关联').click();
    await button('撤销关联确认').waitFor();
    await page.getByText('批次概览', { exact: true }).first().click();
    await button('确认迁入').click();
    await page
      .getByText(/提交迁入/)
      .first()
      .waitFor();
    await page.getByText('确认迁入', { exact: true }).last().click();
    await page.getByText('迁入已完成').first().waitFor();
    assert.equal(
      submitted,
      new Date(1700000000000 + events.length).toISOString(),
    );
    assert.deepEqual(errors, []);
    console.log(width, '原表、分页、定位、批量映射、切表通过');
    await page.close();
  }
} finally {
  await browser.close();
}

import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fixture } from './component-server.mjs';
const serve = await fixture('test/CashCorrectionFixture.jsx');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(3500);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', serve);
    const base = 'http://127.0.0.1/';
    let reads = 0;
    await page.route('**/bills/statements?**', (r) => {
      reads++;
      return r.fulfill({
        json: {
          items: [
            { id: 'one', collectibleAmount: 60 },
            { id: 'two', collectibleAmount: 100 },
          ],
          total: 2,
        },
      });
    });
    await page.goto(base);
    const input = page.locator('input[name="amount"]');
    await input.waitFor();
    assert.equal(await input.inputValue(), '60');
    await input.fill('40');
    await page.getByText(/所选账单还差.*20.00/).waitFor();
    assert.equal(reads, 0);
    await input.fill('90');
    await page.getByText(/预计剩余待收.*70.00/).waitFor();
    await input.fill('180');
    await page.getByText(/预计留作预付.*20.00/).waitFor();
    const press = (name) =>
      page.getByRole('button', { name, exact: true }).click();
    await press('误录处理');
    await page.getByText('查找原收付款流水').waitFor();
    assert.equal(await page.getByText('永久删除').count(), 0);
    await press('确属误录，核对删除');
    await page.getByText(/无法恢复/).waitFor();
    await press('取消');
    assert.notEqual(await page.title(), 'written');
    await page.goto(base + '?viewer');
    await input.waitFor();
    assert.equal(await page.getByText('误录处理').count(), 0);
    await page.goto(base + '?multi');
    await input.fill('90');
    await page.getByText(/第二单.*预计抵扣.*30.00/).waitFor();
    await page.route('**/payments/in/refunds', (r) =>
      r.fulfill({
        json: [
          { id: 'ref-1', amount: 50, method: 'CASH', refundedAt: '2027-01-01' },
        ],
      }),
    );
    await page.goto(base + '?history');
    await page.getByText(/原收款.*180\.00.*退款后净收.*130\.00/).waitFor();
    await press('冲正付款');
    await page.getByText(/本笔净付.*120\.00.*→.*0\.00/).waitFor();
    assert.equal(
      await page.locator('input[name="reason"]').getAttribute('required'),
      '',
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}

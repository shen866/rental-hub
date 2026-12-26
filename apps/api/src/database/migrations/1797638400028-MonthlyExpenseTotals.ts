import type { MigrationInterface, QueryRunner } from 'typeorm';

// 各来源仅使用本表的行版本，避免并发修改父单和明细时漏算或重复扣减。
const sources = [
  {
    table: 'expense_items',
    date: '"periodStart"',
    filter: '"deletedAt" IS NULL',
    measures: {
      items: '1',
      payable: 'amount',
      utility: "CASE WHEN category='UTILITY' THEN amount ELSE 0 END",
    },
  },
  {
    table: 'expenses',
    date: '"dueDate"',
    filter: `source<>'DEPOSIT' AND "deletedAt" IS NULL AND status<>'VOID' AND "totalAmount">0`,
    measures: {
      due: '"totalAmount"-"settlementOffsetAmount"',
      settled: 'LEAST("paidAmount","totalAmount"-"settlementOffsetAmount")',
    },
  },
  {
    table: 'disbursements',
    date: `"paidAt" AT TIME ZONE 'Asia/Shanghai'`,
    filter: 'true',
    measures: { cash: 'amount' },
  },
] as const;
type Source = (typeof sources)[number];

const excluded = `"scopeId" IS NOT NULL AND ("deletedAt" IS NOT NULL OR status='VOID' OR source NOT IN ('CONTRACT','MANUAL'))`;

/** 同一条 SQL 的旧值取负、新值取正，按月合并后按固定顺序加锁。回填与写入共享口径。 */
function applyDelta(source: Source, added?: string, removed?: string) {
  const { table, date, filter, measures } = source;
  const keys = Object.keys(measures);
  const select = (rows: string, sign: string) => `
    SELECT "scopeId",date_trunc('month',(${date})::timestamp)::date AS month,
      ${Object.entries(measures)
        .map(([name, expr]) => `${sign}(${expr}) AS ${name}`)
        .join(',')}
    FROM ${rows} WHERE "scopeId" IS NOT NULL AND ${filter}`;
  const changes = [
    added && select(added, ''),
    removed && select(removed, '-'),
  ].filter(Boolean);
  const removeExcluded =
    table === 'expenses' && removed
      ? `
    DELETE FROM public.ledger_expense_exclusions x USING ${removed} r
    WHERE x."scopeId"=r."scopeId" AND x."expenseId"=r.id;`
      : '';
  const addExcluded =
    table === 'expenses' && added
      ? `
    INSERT INTO public.ledger_expense_exclusions ("scopeId","expenseId")
    SELECT "scopeId",id FROM ${added} WHERE ${excluded};`
      : '';
  return `${removeExcluded}${addExcluded}
    INSERT INTO public.ledger_expense_months AS t ("scopeId",month,${keys.join(',')})
    SELECT "scopeId",month,${keys.map((k) => 'SUM(' + k + ')').join(',')}
    FROM (${changes.join(' UNION ALL ')}) changes
    GROUP BY 1,2 HAVING ${keys.map((k) => 'SUM(' + k + ')<>0').join(' OR ')}
    ORDER BY 1,2
    ON CONFLICT ("scopeId",month) DO UPDATE SET
      ${keys.map((k) => `${k}=t.${k}+EXCLUDED.${k}`).join(',')};`;
}

const operations = ['INSERT', 'UPDATE', 'DELETE'] as const;

export class MonthlyExpenseTotals1797638400028 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE expenses,expense_items,disbursements IN SHARE ROW EXCLUSIVE MODE;
      CREATE TABLE ledger_expense_months (
        "scopeId" uuid NOT NULL, month date NOT NULL, items bigint NOT NULL DEFAULT 0,
        payable numeric NOT NULL DEFAULT 0, utility numeric NOT NULL DEFAULT 0,
        due numeric NOT NULL DEFAULT 0, settled numeric NOT NULL DEFAULT 0,
        cash numeric NOT NULL DEFAULT 0, PRIMARY KEY ("scopeId",month)
      );
      CREATE TABLE ledger_expense_exclusions (
        "scopeId" uuid NOT NULL, "expenseId" uuid NOT NULL, PRIMARY KEY ("scopeId","expenseId")
      );
      CREATE INDEX ledger_items_by_expense ON expense_items ("expenseId","periodStart") WHERE "deletedAt" IS NULL;
      CREATE FUNCTION public.clear_empty_expense_month() RETURNS trigger LANGUAGE plpgsql
      SET search_path=pg_catalog,pg_temp AS $body$
      BEGIN
        DELETE FROM public.ledger_expense_months WHERE "scopeId"=NEW."scopeId" AND month=NEW.month;
        RETURN NULL;
      END $body$;
      CREATE TRIGGER clear_empty_expense_month AFTER UPDATE ON ledger_expense_months
      FOR EACH ROW WHEN (NEW.items=0 AND NEW.payable=0 AND NEW.utility=0 AND NEW.due=0 AND NEW.settled=0 AND NEW.cash=0)
      EXECUTE FUNCTION public.clear_empty_expense_month();

      CREATE FUNCTION public.rebuild_expense_months() RETURNS void LANGUAGE plpgsql
      SET search_path=pg_catalog,pg_temp AS $body$
      BEGIN
        LOCK TABLE public.expenses,public.expense_items,public.disbursements IN SHARE ROW EXCLUSIVE MODE;
        DELETE FROM public.ledger_expense_months;
        DELETE FROM public.ledger_expense_exclusions;
        ${sources.map((s) => applyDelta(s, 'public.' + s.table)).join('\n')}
      END $body$;
      REVOKE ALL ON FUNCTION public.rebuild_expense_months() FROM PUBLIC;
      SELECT public.rebuild_expense_months();
    `);
    for (const name of ['ledger_expense_months', 'ledger_expense_exclusions']) {
      await runner.query(`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY;
        CREATE POLICY current_apartment ON ${name} FOR SELECT
        USING ("scopeId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid);`);
    }
    for (const source of sources) {
      for (const op of operations) {
        const name = 'ledger_' + source.table + '_' + op.toLowerCase();
        const added = op !== 'DELETE' ? 'new_rows' : undefined;
        const removed = op !== 'INSERT' ? 'old_rows' : undefined;
        await runner.query(`
          CREATE FUNCTION public.${name}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
          SET search_path=pg_catalog,pg_temp AS $body$
          BEGIN
            ${applyDelta(source, added, removed)}
            RETURN NULL;
          END $body$;
          REVOKE ALL ON FUNCTION public.${name}() FROM PUBLIC;
          CREATE TRIGGER ${name} AFTER ${op} ON public.${source.table}
          REFERENCING ${removed ? 'OLD TABLE AS old_rows' : ''} ${added ? 'NEW TABLE AS new_rows' : ''}
          FOR EACH STATEMENT EXECUTE FUNCTION public.${name}();
        `);
      }
    }
  }

  async down(runner: QueryRunner) {
    for (const source of sources) {
      for (const op of operations) {
        const name = 'ledger_' + source.table + '_' + op.toLowerCase();
        await runner.query(
          `DROP TRIGGER ${name} ON public.${source.table}; DROP FUNCTION public.${name}();`,
        );
      }
    }
    await runner.query(`DROP FUNCTION public.rebuild_expense_months();
      DROP INDEX ledger_items_by_expense;
      DROP TABLE ledger_expense_exclusions,ledger_expense_months;
      DROP FUNCTION public.clear_empty_expense_month();`);
  }
}

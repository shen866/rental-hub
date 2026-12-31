import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AssistantPrivacy1797638400041 implements MigrationInterface {
  async up(q: QueryRunner) {
    // 旧问题和自定义标题可能含有隐私。仅从固定主题重建，不复制任意文本。
    await q.query(`
      ALTER TABLE assistant_turns ADD COLUMN request_digest text;
      UPDATE assistant_turns SET question = CASE
        WHEN answer#>'{cards,1}' IS NOT NULL THEN '经营查询'
        WHEN answer#>>'{cards,0,id}' = 'vacancy' THEN '空房'
        WHEN answer#>>'{cards,0,id}' = 'receivables' THEN '待收账款'
        WHEN answer#>>'{cards,0,id}' = 'today' THEN '今日待办'
        WHEN question ~ '收支|流水|现金流' THEN '查看收支流水'
        WHEN question ~ '月报|经营|利润' THEN '查看经营月报'
        WHEN question ~ '维修|工单' THEN '查看维修工单'
        WHEN question ~ '应付|支出|付款' THEN '查看应付与支出'
        WHEN question ~ '收款|账单|收费|房租|待收|欠租|欠款' THEN '查看账单'
        WHEN question ~ '租约|退房|换房|续租' THEN '查看租约'
        WHEN question ~ '招租|带看|预订|签约' THEN '查看招租'
        ELSE '已隐藏提问内容' END;
      UPDATE assistant_sessions s SET title = COALESCE((
        SELECT t.question FROM assistant_turns t
        WHERE s.account_id=t.account_id AND s.id=t.session_id AND t.ordinal=1
      ), '已隐藏会话标题');
    `);
  }

  async down(q: QueryRunner) {
    // 隐私清理不可逆，回退表结构时不恢复原文。
    await q.query('ALTER TABLE assistant_turns DROP COLUMN request_digest');
  }
}

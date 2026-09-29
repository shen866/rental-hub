import { Collapse, Drawer, Table, Typography } from 'antd';
import type { MetricDetail } from '../../../lib/investment/metrics';

interface MetricDetailDrawerProps {
  detail: MetricDetail | null;
  onClose: () => void;
}

/** 单指标计算过程展开：公式 + 分节（参数行 / 明细表 / 说明） */
export default function MetricDetailDrawer({
  detail,
  onClose,
}: MetricDetailDrawerProps) {
  return (
    <Drawer
      title={detail ? `${detail.name} · 计算过程` : '计算过程'}
      open={!!detail}
      onClose={onClose}
      width={720}
    >
      {detail && (
        <>
          <div style={{ marginBottom: 12 }}>
            <Typography.Text strong style={{ fontSize: 22, marginRight: 12 }}>
              {detail.value}
            </Typography.Text>
            <Typography.Text type="secondary">{detail.desc}</Typography.Text>
          </div>
          {detail.formula && (
            <Typography.Paragraph>
              <Typography.Text code style={{ fontSize: 13 }}>
                {detail.formula}
              </Typography.Text>
            </Typography.Paragraph>
          )}
          <Collapse
            defaultActiveKey={detail.sections.map((_, i) => String(i))}
            items={detail.sections.map((section, si) => ({
              key: String(si),
              label: section.title,
              children: (
                <div>
                  {section.formula && (
                    <Typography.Paragraph style={{ marginBottom: 8 }}>
                      <Typography.Text code>{section.formula}</Typography.Text>
                    </Typography.Paragraph>
                  )}
                  {section.lines && (
                    <div
                      style={{
                        marginBottom: section.table || section.note ? 12 : 0,
                      }}
                    >
                      {section.lines.map((line, li) => (
                        <div
                          key={li}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 16,
                            padding: '4px 0',
                            borderBottom: '1px solid rgba(5,5,5,0.06)',
                            fontWeight: line.strong ? 600 : 400,
                          }}
                        >
                          <span>{line.label}</span>
                          <span
                            style={{
                              textAlign: 'right',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {line.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {section.table && (
                    <Table
                      size="small"
                      pagination={false}
                      rowKey={(row) => row.cells.join('|')}
                      columns={section.table.head.map((title) => ({
                        title,
                        render: (
                          _: unknown,
                          row: { cells: string[]; hl?: boolean },
                        ) => {
                          const index = section.table.head.indexOf(title);
                          return (
                            <span
                              style={
                                row.hl
                                  ? {
                                      background: '#e6f4ff',
                                      padding: '2px 4px',
                                      borderRadius: 4,
                                    }
                                  : undefined
                              }
                            >
                              {row.cells[index]}
                            </span>
                          );
                        },
                      }))}
                      dataSource={section.table.rows}
                      locale={{ emptyText: '—' }}
                    />
                  )}
                  {section.note && (
                    <Typography.Paragraph
                      type="secondary"
                      style={{ marginTop: 12, marginBottom: 0 }}
                    >
                      {section.note}
                    </Typography.Paragraph>
                  )}
                </div>
              ),
            }))}
          />
        </>
      )}
    </Drawer>
  );
}

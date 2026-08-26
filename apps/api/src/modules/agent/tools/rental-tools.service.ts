import { Injectable } from '@nestjs/common';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { ApartmentsService } from '../../apartments/apartments.service';
import { TenantsService } from '../../tenants/tenants.service';
import { LeasesService } from '../../leases/services/leases.service';
import { BillsService } from '../../bills/services/bills.service';
import { MeterReadingsService } from '../../bills/services/meter-readings.service';
import { PaymentsService } from '../../bills/services/payments.service';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { LedgerService } from '../../ledger/ledger.service';
import { ListLeasesQueryDto } from '../../leases/dto/list-leases-query.dto';
import { ListBillsQueryDto } from '../../bills/dto/list-bills-query.dto';
import { PaymentMethod } from '../../bills/entities/payment.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { BillStatus } from '../../bills/entities/bill.entity';

/**
 * Agent 工具集合：围绕三大核心场景（快速统计、关联查询、操作引导）设计。
 */
@Injectable()
export class RentalToolsService {
  constructor(
    private readonly apartmentsService: ApartmentsService,
    private readonly tenantsService: TenantsService,
    private readonly leasesService: LeasesService,
    private readonly billsService: BillsService,
    private readonly meterReadingsService: MeterReadingsService,
    private readonly paymentsService: PaymentsService,
    private readonly billingEngineService: BillingEngineService,
    private readonly ledgerService: LedgerService,
  ) {}

  buildTools(): DynamicStructuredTool[] {
    return [
      // ========== 场景一：快速统计/汇总 ==========
      this.quickStatsTool(),
      this.occupancySummaryTool(),
      this.delinquentAccountsTool(),
      this.revenueByApartmentTool(),

      // ========== 场景二：关联数据查询 ==========
      this.getApartmentFullStatusTool(),
      this.getLeaseWithDetailsTool(),
      this.findExpiringLeasesTool(),
      this.searchByKeywordTool(),

      // ========== 场景三：操作引导 ==========
      this.leaseLifecycleGuideTool(),
      this.billingGuideTool(),
      this.generateBillsTool(),
      this.recordPaymentTool(),
      this.recordMeterReadingTool(),

      // ========== 基础数据工具（备用） ==========
      this.listApartmentsTool(),
      this.listTenantsTool(),
      this.listBillsTool(),
    ];
  }

  // =====================================================================
  // 场景一：快速统计/汇总
  // =====================================================================

  private quickStatsTool() {
    return new DynamicStructuredTool({
      name: 'get_quick_stats',
      description:
        '快速获取关键业务指标（KPI），支持不同时间周期（本月/上月/本年）。返回：应收总额、已收总额、逾期金额、入住率、活跃租约数等核心指标。',
      schema: z.object({
        period: z
          .enum(['this_month', 'last_month', 'this_year', 'last_year'])
          .describe('统计周期'),
      }),
      func: async ({ period }) => {
        const now = new Date();
        let targetDate: Date;

        switch (period) {
          case 'last_month':
            targetDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            break;
          case 'this_year':
            targetDate = new Date(now.getFullYear(), 0, 1);
            break;
          case 'last_year':
            targetDate = new Date(now.getFullYear() - 1, 0, 1);
            break;
          default:
            targetDate = new Date(now.getFullYear(), now.getMonth(), 1);
        }

        const periodStr = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}`;

        const overview = await this.ledgerService.overview(periodStr);
        const apartments = await this.apartmentsService.list();
        const totalRooms = apartments.reduce(
          (sum, a) => sum + (a.rooms?.length ?? 0),
          0,
        );
        const occupiedRooms = apartments.reduce(
          (sum, a) =>
            sum + (a.rooms?.filter((r) => r.status === 'OCCUPIED').length ?? 0),
          0,
        );

        const unpaidBills = await this.billsService.list(BillStatus.UNPAID);
        const overdueAmount = unpaidBills
          .filter((b) => new Date(b.dueDate) < now)
          .reduce((sum, b) => sum + Number(b.totalAmount), 0);

        return JSON.stringify({
          period,
          periodLabel:
            period === 'this_month'
              ? '本月'
              : period === 'last_month'
                ? '上月'
                : period === 'this_year'
                  ? '本年'
                  : '去年',
          totalReceivable: overview.receivable,
          totalPayable: overview.payable,
          grossProfit: overview.grossProfit,
          occupancyRate:
            totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
          activeLeaseCount: (
            await this.leasesService.list({ status: LeaseStatus.ACTIVE })
          ).length,
          overdueAmount: Math.round(overdueAmount * 100) / 100,
          overdueBillCount: unpaidBills.filter((b) => new Date(b.dueDate) < now)
            .length,
        });
      },
    });
  }

  private occupancySummaryTool() {
    return new DynamicStructuredTool({
      name: 'occupancy_summary',
      description:
        '详细的入住率分析，按公寓展示：总房间数、已入住、空置、维修中、入住率。',
      schema: z.object({}),
      func: async () => {
        const apartments = await this.apartmentsService.list();
        const summary = apartments.map((apt) => {
          const rooms = apt.rooms ?? [];
          const total = rooms.length;
          const occupied = rooms.filter((r) => r.status === 'OCCUPIED').length;
          const vacant = rooms.filter((r) => r.status === 'VACANT').length;
          const maintenance = rooms.filter(
            (r) => r.status === 'MAINTENANCE',
          ).length;
          return {
            id: apt.id,
            name: apt.name,
            address: apt.address,
            totalRooms: total,
            occupiedRooms: occupied,
            vacantRooms: vacant,
            maintenanceRooms: maintenance,
            occupancyRate: total > 0 ? Math.round((occupied / total) * 100) : 0,
          };
        });
        return JSON.stringify(summary);
      },
    });
  }

  private delinquentAccountsTool() {
    return new DynamicStructuredTool({
      name: 'get_delinquent_accounts',
      description:
        '获取逾期账单列表，支持按逾期天数筛选（3天/7天/15天/30天以上）。返回：账单金额、逾期天数、租客联系方式、房间信息。',
      schema: z.object({
        minDaysOverdue: z
          .number()
          .optional()
          .describe('最少逾期天数，默认 7 天。可选值: 3, 7, 15, 30'),
      }),
      func: async ({ minDaysOverdue = 7 }) => {
        const allUnpaid = await this.billsService.list(BillStatus.UNPAID);
        const now = new Date();

        const overdueBills = allUnpaid
          .map((bill) => {
            const dueDate = new Date(bill.dueDate);
            const daysOverdue = Math.floor(
              (now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24),
            );
            return { bill, daysOverdue };
          })
          .filter((x) => x.daysOverdue >= minDaysOverdue)
          .sort((a, b) => b.daysOverdue - a.daysOverdue)
          .slice(0, 100);

        return JSON.stringify({
          totalCount: overdueBills.length,
          totalAmount:
            Math.round(
              overdueBills.reduce(
                (sum, x) => sum + Number(x.bill.totalAmount),
                0,
              ) * 100,
            ) / 100,
          minDaysOverdue,
          bills: overdueBills.map(({ bill, daysOverdue }) => ({
            billId: bill.id,
            amount: bill.totalAmount,
            daysOverdue,
            dueDate: bill.dueDate,
            roomNo: bill.lease?.room?.roomNo,
            tenantName: bill.lease?.tenant?.name,
            tenantPhone: bill.lease?.tenant?.phone,
            apartmentName: bill.lease?.room?.apartment?.name,
          })),
        });
      },
    });
  }

  private revenueByApartmentTool() {
    return new DynamicStructuredTool({
      name: 'get_revenue_by_apartment',
      description:
        '按公寓统计收入分布，支持指定账期。对比各公寓的应收、已收、逾期情况。',
      schema: z.object({
        period: z.string().describe('账期 YYYY-MM，如 2026-08'),
      }),
      func: async ({ period }) => {
        const overview = await this.ledgerService.overview(period);
        return JSON.stringify({
          period,
          apartments: overview.rows.map((r) => ({
            apartmentId: r.apartmentId,
            receivable: r.receivable,
            collected: r.receivable - r.grossProfit - r.payable,
            pendingAmount: r.payable,
            occupancy: Math.round((r.occupancy ?? 0) * 100),
            rentCoverage: Math.round((r.rentCoverage ?? 0) * 100),
            grossProfit: r.grossProfit,
          })),
          totalReceivable: overview.receivable,
          totalGrossProfit: overview.grossProfit,
        });
      },
    });
  }

  // =====================================================================
  // 场景二：关联数据查询
  // =====================================================================

  private getApartmentFullStatusTool() {
    return new DynamicStructuredTool({
      name: 'get_apartment_full_status',
      description:
        '获取指定公寓的完整运营状态：房间列表、每个房间的租客、租约状态、当前账单。适用于了解某个公寓的整体运营。',
      schema: z.object({
        apartmentId: z.string().describe('公寓 ID'),
      }),
      func: async ({ apartmentId }) => {
        const apt = await this.apartmentsService.getById(apartmentId);
        const leases = await this.leasesService.list({});
        const apartmentLeases = leases.filter(
          (l) => l.room?.apartmentId === apartmentId,
        );
        const bills = await this.billsService.list();

        return JSON.stringify({
          apartment: {
            id: apt.id,
            name: apt.name,
            address: apt.address,
          },
          rooms:
            apt.rooms?.map((room) => {
              const roomLease = apartmentLeases.find(
                (l) => l.roomId === room.id && l.status === LeaseStatus.ACTIVE,
              );
              const roomBills = bills.filter(
                (b) => b.leaseId === roomLease?.id,
              );
              const unpaidBill = roomBills.find(
                (b) => b.status === BillStatus.UNPAID,
              );

              return {
                roomId: room.id,
                roomNo: room.roomNo,
                status: room.status,
                area: room.area,
                lease: roomLease
                  ? {
                      id: roomLease.id,
                      status: roomLease.status,
                      startDate: roomLease.startDate,
                      endDate: roomLease.endDate,
                      rentAmount: roomLease.rentAmount,
                      tenant: roomLease.tenant
                        ? {
                            id: roomLease.tenant.id,
                            name: roomLease.tenant.name,
                            phone: roomLease.tenant.phone,
                          }
                        : null,
                    }
                  : null,
                currentBill: unpaidBill
                  ? {
                      id: unpaidBill.id,
                      totalAmount: unpaidBill.totalAmount,
                      dueDate: unpaidBill.dueDate,
                      daysOverdue:
                        new Date() > new Date(unpaidBill.dueDate)
                          ? Math.floor(
                              (Date.now() -
                                new Date(unpaidBill.dueDate).getTime()) /
                                (1000 * 60 * 60 * 24),
                            )
                          : 0,
                    }
                  : null,
              };
            }) ?? [],
        });
      },
    });
  }

  private getLeaseWithDetailsTool() {
    return new DynamicStructuredTool({
      name: 'get_lease_full_details',
      description:
        '获取租约的完整详情：租客信息、房间、费用明细、账单历史、收款记录、押金。适用于处理退房结算、费用核对等场景。',
      schema: z.object({
        leaseId: z.string().describe('租约 ID'),
      }),
      func: async ({ leaseId }) => {
        const lease = await this.leasesService.getById(leaseId);
        const bills = await this.billsService.list();
        const leaseBills = bills.filter((b) => b.leaseId === leaseId);

        return JSON.stringify({
          lease: {
            id: lease.id,
            status: lease.status,
            rentAmount: lease.rentAmount,
            rentCycle: lease.rentCycle,
            startDate: lease.startDate,
            endDate: lease.endDate,
            depositAmount: lease.depositAmount,
            keyDepositAmount: lease.keyDepositAmount,
            waterUnitPrice: lease.waterUnitPrice,
            powerUnitPrice: lease.powerUnitPrice,
          },
          tenant: lease.tenant
            ? {
                id: lease.tenant.id,
                name: lease.tenant.name,
                phone: lease.tenant.phone,
                idNumber: lease.tenant.idNumber,
              }
            : null,
          room: lease.room
            ? {
                id: lease.room.id,
                roomNo: lease.room.roomNo,
                area: lease.room.area,
                apartmentName: lease.room.apartment?.name,
                apartmentAddress: lease.room.apartment?.address,
              }
            : null,
          fees:
            lease.fees?.map((f) => ({
              id: f.id,
              name: f.name,
              type: f.type,
              amount: f.amount,
            })) ?? [],
          billSummary: {
            totalBills: leaseBills.length,
            paidBills: leaseBills.filter((b) => b.status === BillStatus.PAID)
              .length,
            unpaidBills: leaseBills.filter(
              (b) => b.status === BillStatus.UNPAID,
            ).length,
            totalBilled: leaseBills.reduce(
              (sum, b) => sum + Number(b.totalAmount),
              0,
            ),
            totalPaid: leaseBills
              .filter((b) => b.status === BillStatus.PAID)
              .reduce((sum, b) => sum + Number(b.totalAmount), 0),
            unpaidAmount: leaseBills
              .filter((b) => b.status === BillStatus.UNPAID)
              .reduce((sum, b) => sum + Number(b.totalAmount), 0),
          },
          recentBills: leaseBills
            .sort(
              (a, b) =>
                new Date(b.billingDate).getTime() -
                new Date(a.billingDate).getTime(),
            )
            .slice(0, 6)
            .map((b) => ({
              id: b.id,
              status: b.status,
              totalAmount: b.totalAmount,
              dueDate: b.dueDate,
              billingDate: b.billingDate,
            })),
        });
      },
    });
  }

  private findExpiringLeasesTool() {
    return new DynamicStructuredTool({
      name: 'find_expiring_leases',
      description:
        '查找即将到期的租约，按到期天数筛选。适用于提前续约提醒、退租准备。',
      schema: z.object({
        days: z
          .number()
          .optional()
          .describe('到期天数阈值，默认 30 天。返回在该天数内到期的租约'),
      }),
      func: async ({ days = 30 }) => {
        const leases = await this.leasesService.list({
          status: LeaseStatus.ACTIVE,
        });
        const now = new Date();
        const expiring = leases
          .map((lease) => {
            const endDate = new Date(lease.endDate);
            const daysLeft = Math.floor(
              (endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
            );
            return { lease, daysLeft };
          })
          .filter((x) => x.daysLeft >= 0 && x.daysLeft <= days)
          .sort((a, b) => a.daysLeft - b.daysLeft);

        return JSON.stringify({
          thresholdDays: days,
          expiringCount: expiring.length,
          leases: expiring.map(({ lease, daysLeft }) => ({
            leaseId: lease.id,
            daysLeft,
            endDate: lease.endDate,
            rentAmount: lease.rentAmount,
            tenantName: lease.tenant?.name,
            tenantPhone: lease.tenant?.phone,
            roomNo: lease.room?.roomNo,
            apartmentName: lease.room?.apartment?.name,
          })),
        });
      },
    });
  }

  private searchByKeywordTool() {
    return new DynamicStructuredTool({
      name: 'search_all',
      description:
        '全局模糊搜索，支持在租客（姓名/手机）、房间（编号）、公寓（名称/地址）中按关键词搜索。适用于快速定位信息。',
      schema: z.object({
        keyword: z.string().describe('搜索关键词（至少 2 个字符）'),
      }),
      func: async ({ keyword }) => {
        if (keyword.length < 2) {
          return JSON.stringify({ error: '关键词至少 2 个字符' });
        }

        const [tenants, apartments, leases] = await Promise.all([
          this.tenantsService.list(keyword),
          this.apartmentsService.list(),
          this.leasesService.list({}),
        ]);

        const lowerKeyword = keyword.toLowerCase();
        const matchingApartments = apartments.filter(
          (a) =>
            a.name.toLowerCase().includes(lowerKeyword) ||
            (a.address && a.address.toLowerCase().includes(lowerKeyword)),
        );

        const matchingRooms = apartments.flatMap((apt) =>
          (apt.rooms ?? [])
            .filter((r) => r.roomNo.toLowerCase().includes(lowerKeyword))
            .map((r) => ({
              ...r,
              apartmentName: apt.name,
              apartmentId: apt.id,
            })),
        );

        const tenantIds = new Set(tenants.map((t) => t.id));
        const matchingLeases = leases.filter(
          (l) =>
            tenantIds.has(l.tenantId) ||
            (l.room?.roomNo &&
              l.room.roomNo.toLowerCase().includes(lowerKeyword)),
        );

        return JSON.stringify({
          totalMatches:
            tenants.length + matchingApartments.length + matchingRooms.length,
          tenants: tenants.map((t) => ({
            id: t.id,
            name: t.name,
            phone: t.phone,
          })),
          apartments: matchingApartments.map((a) => ({
            id: a.id,
            name: a.name,
            address: a.address,
          })),
          rooms: matchingRooms.map((r) => ({
            id: r.id,
            roomNo: r.roomNo,
            status: r.status,
            apartmentName: r.apartmentName,
          })),
          leases: matchingLeases.map((l) => ({
            id: l.id,
            status: l.status,
            roomNo: l.room?.roomNo,
            tenantName: l.tenant?.name,
          })),
        });
      },
    });
  }

  // =====================================================================
  // 场景三：操作引导
  // =====================================================================

  private leaseLifecycleGuideTool() {
    return new DynamicStructuredTool({
      name: 'get_lease_lifecycle',
      description:
        '租约全生命周期操作指南。根据租约当前状态，提供下一步可执行操作列表及所需条件。适用于处理签约、续租、退房等流程。',
      schema: z.object({
        leaseId: z.string().describe('租约 ID'),
      }),
      func: async ({ leaseId }) => {
        const lease = await this.leasesService.getById(leaseId);

        const guides: Record<
          string,
          { nextSteps: string[]; requiredData: string[] }
        > = {
          [LeaseStatus.DRAFT]: {
            nextSteps: [
              '1. 确认租客身份信息已完善',
              '2. 确认房间已腾退且状态良好',
              '3. 填写租金、押金、水电费标准',
              '4. 确认起止日期',
              '5. 调用 activate_lease 激活租约',
            ],
            requiredData: [
              '租客身份证',
              '房间 ID',
              '租金金额',
              '押金金额',
              '起租日期',
            ],
          },
          [LeaseStatus.ACTIVE]: {
            nextSteps: [
              '1. 查看当前账单状态',
              '2. 如有逾期账单，可发送催缴通知',
              '3. 如即将到期（30天内），准备续约流程',
              '4. 租客退房：发起退租流程',
              '5. 正常结束：等租约到期自动终止',
            ],
            requiredData: ['租约 ID', '租客联系方式'],
          },
          [LeaseStatus.EXPIRED]: {
            nextSteps: [
              '1. 确认租客已搬离',
              '2. 检查房间状态（对比入住时）',
              '3. 结算剩余账单和押金',
              '4. 调用 terminate_lease 正式终止',
              '5. 释放房间资源',
            ],
            requiredData: ['最终结算金额', '押金退还方式'],
          },
          [LeaseStatus.TERMINATED]: {
            nextSteps: [
              '1. 租约已终止，不可再操作',
              '2. 如需恢复，请联系管理员',
              '3. 房间已释放，可重新出租',
            ],
            requiredData: [],
          },
          [LeaseStatus.RENEWED]: {
            nextSteps: [
              '1. 新租约已创建',
              '2. 确认新合同条款',
              '3. 旧租约待结算',
              '4. 检查新旧租约的押金转移',
            ],
            requiredData: ['新租约 ID', '押金确认'],
          },
        };

        const guide = guides[lease.status] || {
          nextSteps: ['当前状态无预设操作指南，请联系管理员'],
          requiredData: [],
        };

        return JSON.stringify({
          lease: {
            id: lease.id,
            status: lease.status,
            statusLabel: this.getStatusLabel(lease.status),
            tenant: lease.tenant?.name,
            roomNo: lease.room?.roomNo,
            endDate: lease.endDate,
          },
          currentStepExplanation: this.getStatusExplanation(lease.status),
          nextSteps: guide.nextSteps,
          requiredData: guide.requiredData,
        });
      },
    });
  }

  private billingGuideTool() {
    return new DynamicStructuredTool({
      name: 'get_billing_guide',
      description:
        '账单处理操作指南。支持：1) 批量生成账单流程说明 2) 收款核销步骤 3) 逾期账单处理建议。',
      schema: z.object({
        action: z
          .enum(['generate', 'collect', 'overdue'])
          .describe('操作类型：生成账单/收款/逾期处理'),
        leaseId: z.string().optional().describe('租约 ID（可选）'),
      }),
      func: async ({ action, leaseId }) => {
        const guides: Record<string, { steps: string[]; tips: string[] }> = {
          generate: {
            steps: [
              '1. 确认账期（默认当前月份）',
              '2. 检查所有生效租约是否已配置费率',
              '3. 调用 generate_bills 批量生成',
              '4. 核对生成结果，修正异常账单',
              '5. 通知租客缴费',
            ],
            tips: [
              '建议在每月 1 号生成账单',
              '如租约中途变更，需手动为该租约单独生成',
              '生成后立即检查账单金额是否正确',
            ],
          },
          collect: {
            steps: [
              '1. 查询该租约的所有未结清账单',
              '2. 确认租客缴纳金额',
              '3. 选择收款方式（微信/支付宝/现金/转账）',
              '4. 调用 record_payment 核销',
              '5. 确认账单状态已更新',
            ],
            tips: [
              '支持部分收款，系统会自动分摊到各账单',
              '押金抵扣请选择 DEPOSIT_DEDUCT 方式',
              '大额收款建议走银行转账',
            ],
          },
          overdue: {
            steps: [
              '1. 获取逾期账单列表（调用 get_delinquent_accounts）',
              '2. 按逾期天数排序，优先处理长期逾期',
              '3. 联系租客催收',
              '4. 协商还款计划',
              '5. 超 30 天可考虑发正式催告',
              '6. 超 60 天可发起法律程序',
            ],
            tips: [
              '记录每次沟通时间和内容',
              '重要客户可上门拜访',
              '避免在非工作时间联系',
            ],
          },
        };

        const guide = guides[action];

        let context: Record<string, unknown> = {};
        if (leaseId && (action === 'collect' || action === 'overdue')) {
          const bills = await this.billsService.list();
          const leaseBills = bills.filter(
            (b) => b.leaseId === leaseId && b.status === BillStatus.UNPAID,
          );
          context = {
            leaseId,
            unpaidBills: leaseBills.map((b) => ({
              id: b.id,
              amount: b.totalAmount,
              dueDate: b.dueDate,
            })),
            totalUnpaidAmount: leaseBills.reduce(
              (sum, b) => sum + Number(b.totalAmount),
              0,
            ),
          };
        }

        return JSON.stringify({
          action,
          actionLabel:
            action === 'generate'
              ? '生成账单'
              : action === 'collect'
                ? '收款核销'
                : '逾期处理',
          steps: guide.steps,
          tips: guide.tips,
          context: Object.keys(context).length > 0 ? context : undefined,
        });
      },
    });
  }

  private generateBillsTool() {
    return new DynamicStructuredTool({
      name: 'generate_bills',
      description:
        '为指定租约或所有生效租约生成当期账单。如不指定租约 ID，则为所有生效租约生成。',
      schema: z.object({
        leaseId: z
          .string()
          .optional()
          .describe('租约 ID（可选，不填则为所有生效租约生成）'),
      }),
      func: async ({ leaseId }) => {
        const result = await this.billingEngineService.generateBills({
          leaseId,
        });
        return JSON.stringify({
          leaseCount: result.leaseCount,
          billCount: result.billIds.length,
          billIds: result.billIds,
          message: `成功为 ${result.leaseCount} 个租约生成 ${result.billIds.length} 张账单`,
        });
      },
    });
  }

  private recordPaymentTool() {
    return new DynamicStructuredTool({
      name: 'record_payment',
      description:
        '为租约记录收款。系统会自动将款项分摊到该租约的所有未结清账单。',
      schema: z.object({
        leaseId: z.string().describe('租约 ID'),
        amount: z.number().describe('收款金额'),
        method: z
          .enum([
            'CASH',
            'WECHAT',
            'ALIPAY',
            'BANK_TRANSFER',
            'OTHER',
            'DEPOSIT_DEDUCT',
          ])
          .optional()
          .describe('收款方式，默认 CASH'),
        note: z.string().optional().describe('备注'),
      }),
      func: async ({ leaseId, amount, method, note }) => {
        const payments = await this.paymentsService.recordLeasePayment(
          leaseId,
          'agent',
          {
            amount,
            method: (method as PaymentMethod) ?? PaymentMethod.CASH,
            note,
          },
        );
        return JSON.stringify({
          success: true,
          paymentCount: payments.length,
          totalAmount: payments.reduce((sum, p) => sum + Number(p.amount), 0),
          billIds: payments.map((p) => p.billId),
          message: `成功为 ${payments.length} 张账单核销 ${payments.reduce((sum, p) => sum + Number(p.amount), 0)} 元`,
        });
      },
    });
  }

  private recordMeterReadingTool() {
    return new DynamicStructuredTool({
      name: 'record_meter_reading',
      description: '为指定房间录入水电抄表读数。',
      schema: z.object({
        roomId: z.string().describe('房间 ID'),
        readingDate: z.string().describe('抄表日期 YYYY-MM-DD'),
        waterValue: z.number().describe('水表读数'),
        powerValue: z.number().describe('电表读数'),
        note: z.string().optional().describe('备注'),
      }),
      func: async ({ roomId, readingDate, waterValue, powerValue, note }) => {
        const result = await this.meterReadingsService.record({
          roomId,
          readingDate,
          waterValue,
          powerValue,
          note,
        });
        return JSON.stringify({
          success: true,
          waterReadingId: result.waterReading.id,
          powerReadingId: result.powerReading.id,
          pendingBillCount: result.pendingBillCount,
          completedBillIds: result.completedBillIds,
          message: `抄表已记录，待生成 ${result.pendingBillCount} 张账单`,
        });
      },
    });
  }

  // =====================================================================
  // 基础数据工具
  // =====================================================================

  private listApartmentsTool() {
    return new DynamicStructuredTool({
      name: 'list_apartments',
      description: '列出所有公寓及其房间数量。',
      schema: z.object({}),
      func: async () => {
        const apartments = await this.apartmentsService.list();
        return JSON.stringify(
          apartments.map((a) => ({
            id: a.id,
            name: a.name,
            address: a.address,
            rooms: a.rooms?.length ?? 0,
          })),
        );
      },
    });
  }

  private listTenantsTool() {
    return new DynamicStructuredTool({
      name: 'list_tenants',
      description: '列出租客信息，可按姓名或手机号搜索。',
      schema: z.object({
        keyword: z.string().optional().describe('搜索关键词（姓名或手机号）'),
      }),
      func: async ({ keyword }) => {
        const tenants = await this.tenantsService.list(keyword);
        return JSON.stringify(
          tenants.map((t) => ({
            id: t.id,
            name: t.name,
            phone: t.phone,
            idNumber: t.idNumber,
          })),
        );
      },
    });
  }

  private listBillsTool() {
    return new DynamicStructuredTool({
      name: 'list_bills',
      description: '列出账单信息，可按状态过滤。',
      schema: z.object({
        status: z
          .enum(['UNPAID', 'PENDING', 'PAID', 'VOID', 'WRITTEN_OFF'])
          .optional()
          .describe('账单状态'),
      }),
      func: async ({ status }) => {
        const bills = await this.billsService.list(
          status as BillStatus | undefined,
        );
        return JSON.stringify(
          bills.map((b) => ({
            id: b.id,
            status: b.status,
            totalAmount: b.totalAmount,
            dueDate: b.dueDate,
            roomNo: b.lease?.room?.roomNo,
            tenantName: b.lease?.tenant?.name,
          })),
        );
      },
    });
  }

  private getStatusLabel(status: LeaseStatus): string {
    const labels: Record<LeaseStatus, string> = {
      [LeaseStatus.DRAFT]: '草稿',
      [LeaseStatus.ACTIVE]: '生效中',
      [LeaseStatus.EXPIRED]: '已到期',
      [LeaseStatus.TERMINATED]: '已终止',
      [LeaseStatus.RENEWED]: '已续租',
    };
    return labels[status] ?? '未知';
  }

  private getStatusExplanation(status: LeaseStatus): string {
    const explanations: Record<LeaseStatus, string> = {
      [LeaseStatus.DRAFT]: '租约尚未生效，通常是已创建但未签字确认的状态。',
      [LeaseStatus.ACTIVE]: '租约正在执行中，租客已入住，租金持续产生。',
      [LeaseStatus.EXPIRED]: '租约已到期，若租客继续居住需尽快续约或办理退租。',
      [LeaseStatus.TERMINATED]: '租约已正式终止，通常因退租或违约导致。',
      [LeaseStatus.RENEWED]: '租约已续租，新的合同条款已生效。',
    };
    return explanations[status] ?? '未知状态';
  }
}

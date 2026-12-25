import { computeRoyalGuardEscortCount } from './governance';
import type {
  FeudalState,
  InnerCourtIncomeLine,
  InnerCourtExpenseLine,
  InnerCourtState,
  InnerCourtLedgerEntry,
  IslandState,
} from './types';

/**
 * Historical Inner Court Treasury (內帑 / 內庫), administered by 內務府 (Inner Court)
 * Strictly separated from State Treasury (國庫), administered by 戶部 (Ministry of Revenue).
 *
 * Historical sources referenced:
 * - 皇莊田租 (Imperial Estates / Crown Lands rent, Ming/Qing 皇莊)
 * - 地方與藩屬貢品 (Regional / Tributary gifts)
 * - 宮內作坊與御用織造 (Imperial Workshops / 織造局・御窯廠)
 * - 內廷鹽礦與市舶餘銀 (Inner Court Salt, Mine & Maritime Trade surplus)
 *
 * Historical daily expenditures (per person, scaled to game economy):
 * - 宮女 (Palace Maids): 0.12 金 / 1.6 糧 日薪與口糧 (月 3.6 金 / 48 糧)
 * - 太監 (Eunuchs): 0.15 金 / 1.8 糧 日薪與口糧 (月 4.5 金 / 54 糧)
 * - 宮內工匠與雜役 (Palace Artisans & Servants): 0.25 金 / 2.2 糧 (月 7.5 金 / 66 糧)
 * - 御前侍衛 (Royal Guards): 0.45 金 / 3.0 糧 (月 13.5 金 / 90 糧)
 * - 皇宮膳房、衣著與修繕 (Imperial Kitchen, Robes & Upkeep): fixed + wall/city scaling
 */

export const INNER_COURT_UNIT_RATES = {
  maid: { label: '宮女', dailyGold: 0.12, dailyFood: 1.6 },
  eunuch: { label: '太監', dailyGold: 0.15, dailyFood: 1.8 },
  artisan: { label: '宮內工匠雜役', dailyGold: 0.25, dailyFood: 2.2 },
  royalGuard: { label: '御前侍衛', dailyGold: 0.45, dailyFood: 3.0 },
} as const;

export function getInnerCourtGuardHeadcount(
  island: Pick<IslandState, 'civilization'>,
  feudal?: FeudalState | null
): number {
  const escort = computeRoyalGuardEscortCount(island, feudal);
  // Real inner-palace shift roster: escort detail + gate sentries + rotation shifts
  return Math.max(8, escort * 4);
}

export function ensureInnerCourtState(
  island: Pick<IslandState, 'id' | 'day' | 'outposts' | 'civilization'>,
  feudal?: FeudalState | null
): InnerCourtState {
  const f = feudal ?? island.civilization.feudal;
  const existing = f?.innerCourt;
  if (existing && typeof existing.gold === 'number' && existing.staff) {
    existing.staff.royalGuards = getInnerCourtGuardHeadcount(island, f);
    if (!Array.isArray(existing.ledger)) existing.ledger = [];
    return existing;
  }

  const guards = getInnerCourtGuardHeadcount(island, f);
  const created: InnerCourtState = {
    gold: 180,
    food: 2400,
    staff: {
      maids: 24,
      eunuchs: 16,
      artisans: 18,
      royalGuards: guards,
    },
    morale: 86,
    loyalty: 88,
    serviceQuality: 85,
    arrearsDays: 0,
    lastSettlementDay: island.day ?? 1,
    lastComplaint: null,
    totalTransferredFromTreasury: 0,
    totalDonatedToTreasury: 0,
    lastDailySummary: null,
    ledger: [
      {
        id: `ic-init-${island.day ?? 1}`,
        day: island.day ?? 1,
        type: 'income',
        category: 'opening',
        gold: 180,
        food: 2400,
        note: '內務府立帳結餘（與戶部國庫嚴格分開）',
      },
    ],
  };

  if (f) {
    f.innerCourt = created;
  }
  return created;
}

export interface InnerCourtBudgetEstimate {
  incomeLines: InnerCourtIncomeLine[];
  expenseLines: InnerCourtExpenseLine[];
  dailyIncomeGold: number;
  dailyIncomeFood: number;
  dailyExpenseGold: number;
  dailyExpenseFood: number;
  dailyNetGold: number;
  dailyNetFood: number;
  monthlyIncomeGold: number;
  monthlyIncomeFood: number;
  monthlyExpenseGold: number;
  monthlyExpenseFood: number;
  monthlyNetGold: number;
  monthlyNetFood: number;
}

export function computeInnerCourtBudget(
  island: Pick<IslandState, 'id' | 'day' | 'outposts' | 'civilization'>,
  feudal?: FeudalState | null
): InnerCourtBudgetEstimate {
  const f = feudal ?? island.civilization.feudal;
  const ic = ensureInnerCourtState(island, f);
  const cityCount = f?.cities?.length ?? 0;
  const outpostCount = island.outposts.filter(
    (o) => o.ownerIslandId === island.id && !o.isIndependent
  ).length;
  const canalCount = f?.canals?.length ?? 0;
  const harvestMult = f?.harvest?.yieldMult ?? 1;
  const wallLevel = f?.order?.wallLevel ?? 0;
  const serviceFactor = Math.max(0.55, Math.min(1.1, ic.serviceQuality / 100));
  const marketActivity = Math.min(10, Math.floor((f?.marketTradedCount ?? 0) / 5));

  // --- Historically Grounded Income Sources ---
  const estateGold = Math.max(4, Math.round((7 + cityCount * 2.5) * (0.75 + harvestMult * 0.25)));
  const estateFood = Math.max(80, Math.round((130 + cityCount * 45) * harvestMult));

  const tributeGold = Math.max(2, Math.round(3 + cityCount * 2 + outpostCount * 1.5));
  const tributeFood = Math.max(20, Math.round(35 + cityCount * 18 + outpostCount * 12));

  const workshopGold = Math.max(
    2,
    Math.round((2 + ic.staff.artisans * 0.28) * serviceFactor)
  );
  const workshopFood = 0;

  const monopolyGold = Math.max(
    3,
    Math.round(5 + canalCount * 2.2 + marketActivity * 0.8 + (f?.roads?.level ?? 0) * 1.2)
  );
  const monopolyFood = 0;

  const incomeLines: InnerCourtIncomeLine[] = [
    {
      id: 'imperial_estates',
      label: '皇莊田租（御莊收成）',
      dailyGold: estateGold,
      dailyFood: estateFood,
      note: `依 ${cityCount} 城皇莊及年景 ×${harvestMult.toFixed(2)}`,
    },
    {
      id: 'tributes',
      label: '地方與藩屬貢品',
      dailyGold: tributeGold,
      dailyFood: tributeFood,
      note: `${cityCount} 座城池・${outpostCount} 處藩屬歲貢`,
    },
    {
      id: 'workshops',
      label: '宮內作坊與御用織造',
      dailyGold: workshopGold,
      dailyFood: workshopFood,
      note: `工匠 ${ic.staff.artisans} 人・服務效率 ${Math.round(serviceFactor * 100)}%`,
    },
    {
      id: 'monopolies',
      label: '內廷鹽礦與市舶餘銀',
      dailyGold: monopolyGold,
      dailyFood: monopolyFood,
      note: `運河 ${canalCount} 條・官道 Lv.${f?.roads?.level ?? 0}`,
    },
  ];

  // --- Historically Grounded Expenditure Lines (based on real headcount!) ---
  const maidsGold = Math.max(1, Math.round(ic.staff.maids * INNER_COURT_UNIT_RATES.maid.dailyGold));
  const maidsFood = Math.max(1, Math.round(ic.staff.maids * INNER_COURT_UNIT_RATES.maid.dailyFood));

  const eunuchsGold = Math.max(1, Math.round(ic.staff.eunuchs * INNER_COURT_UNIT_RATES.eunuch.dailyGold));
  const eunuchsFood = Math.max(1, Math.round(ic.staff.eunuchs * INNER_COURT_UNIT_RATES.eunuch.dailyFood));

  const artisansGold = Math.max(1, Math.round(ic.staff.artisans * INNER_COURT_UNIT_RATES.artisan.dailyGold));
  const artisansFood = Math.max(1, Math.round(ic.staff.artisans * INNER_COURT_UNIT_RATES.artisan.dailyFood));

  const guardsGold = Math.max(1, Math.round(ic.staff.royalGuards * INNER_COURT_UNIT_RATES.royalGuard.dailyGold));
  const guardsFood = Math.max(1, Math.round(ic.staff.royalGuards * INNER_COURT_UNIT_RATES.royalGuard.dailyFood));

  const upkeepGold = Math.round(4 + wallLevel * 1.2 + cityCount * 0.5);
  const upkeepFood = Math.round(18 + wallLevel * 4);

  const expenseLines: InnerCourtExpenseLine[] = [
    {
      id: 'maids',
      label: '宮女月例與口糧',
      headcount: ic.staff.maids,
      unitDailyGold: INNER_COURT_UNIT_RATES.maid.dailyGold,
      unitDailyFood: INNER_COURT_UNIT_RATES.maid.dailyFood,
      dailyGold: maidsGold,
      dailyFood: maidsFood,
    },
    {
      id: 'eunuchs',
      label: '太監廩祿與口糧',
      headcount: ic.staff.eunuchs,
      unitDailyGold: INNER_COURT_UNIT_RATES.eunuch.dailyGold,
      unitDailyFood: INNER_COURT_UNIT_RATES.eunuch.dailyFood,
      dailyGold: eunuchsGold,
      dailyFood: eunuchsFood,
    },
    {
      id: 'artisans',
      label: '宮內工匠雜役工食',
      headcount: ic.staff.artisans,
      unitDailyGold: INNER_COURT_UNIT_RATES.artisan.dailyGold,
      unitDailyFood: INNER_COURT_UNIT_RATES.artisan.dailyFood,
      dailyGold: artisansGold,
      dailyFood: artisansFood,
    },
    {
      id: 'royal_guards',
      label: '御前侍衛餉銀與口糧',
      headcount: ic.staff.royalGuards,
      unitDailyGold: INNER_COURT_UNIT_RATES.royalGuard.dailyGold,
      unitDailyFood: INNER_COURT_UNIT_RATES.royalGuard.dailyFood,
      dailyGold: guardsGold,
      dailyFood: guardsFood,
    },
    {
      id: 'palace_upkeep',
      label: '御膳、衣著與宮殿修繕',
      headcount: 1,
      unitDailyGold: upkeepGold,
      unitDailyFood: upkeepFood,
      dailyGold: upkeepGold,
      dailyFood: upkeepFood,
    },
  ];

  const dailyIncomeGold = incomeLines.reduce((s, l) => s + l.dailyGold, 0);
  const dailyIncomeFood = incomeLines.reduce((s, l) => s + l.dailyFood, 0);
  const dailyExpenseGold = expenseLines.reduce((s, l) => s + l.dailyGold, 0);
  const dailyExpenseFood = expenseLines.reduce((s, l) => s + l.dailyFood, 0);

  return {
    incomeLines,
    expenseLines,
    dailyIncomeGold,
    dailyIncomeFood,
    dailyExpenseGold,
    dailyExpenseFood,
    dailyNetGold: dailyIncomeGold - dailyExpenseGold,
    dailyNetFood: dailyIncomeFood - dailyExpenseFood,
    monthlyIncomeGold: dailyIncomeGold * 30,
    monthlyIncomeFood: dailyIncomeFood * 30,
    monthlyExpenseGold: dailyExpenseGold * 30,
    monthlyExpenseFood: dailyExpenseFood * 30,
    monthlyNetGold: (dailyIncomeGold - dailyExpenseGold) * 30,
    monthlyNetFood: (dailyIncomeFood - dailyExpenseFood) * 30,
  };
}

function pushInnerLedger(ic: InnerCourtState, entry: Omit<InnerCourtLedgerEntry, 'id'>): void {
  const full: InnerCourtLedgerEntry = {
    ...entry,
    id: `icl-${entry.day}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
  };
  ic.ledger = [full, ...(ic.ledger ?? [])].slice(0, 40);
}

/**
 * Settles one day of Emperor's private purse (內帑) strictly separately from 國庫.
 */
export function runInnerCourtDailySettlement(
  island: IslandState,
  feudal: FeudalState
): {
  incomeGold: number;
  incomeFood: number;
  expenseGoldPaid: number;
  expenseFoodPaid: number;
  shortGold: number;
  shortFood: number;
  staffLeft: number;
  complaint: string | null;
  warning: string | null;
} {
  const day = island.day;
  const ic = ensureInnerCourtState(island, feudal);
  const budget = computeInnerCourtBudget(island, feudal);

  // 1) Collect inner-court historical revenues strictly into 內帑
  ic.gold += budget.dailyIncomeGold;
  ic.food += budget.dailyIncomeFood;
  pushInnerLedger(ic, {
    day,
    type: 'income',
    category: 'revenue',
    gold: budget.dailyIncomeGold,
    food: budget.dailyIncomeFood,
    note: `內帑日入（皇莊＋貢品＋織造＋鹽礦市舶）`,
  });

  // 2) Pay palace staff & upkeep strictly out of 內帑 (NEVER from 國庫!)
  const goldPaid = Math.min(ic.gold, budget.dailyExpenseGold);
  const foodPaid = Math.min(ic.food, budget.dailyExpenseFood);
  const shortGold = Math.max(0, budget.dailyExpenseGold - goldPaid);
  const shortFood = Math.max(0, budget.dailyExpenseFood - foodPaid);
  ic.gold -= goldPaid;
  ic.food -= foodPaid;

  pushInnerLedger(ic, {
    day,
    type: 'expense',
    category: 'palace_payroll',
    gold: goldPaid,
    food: foodPaid,
    note: `內廷支出（宮女${ic.staff.maids}・太監${ic.staff.eunuchs}・工匠${ic.staff.artisans}・侍衛${ic.staff.royalGuards}・修繕）`,
  });

  let staffLeft = 0;
  let complaint: string | null = null;
  let warning: string | null = null;

  if (shortGold > 0 || shortFood > 0) {
    ic.arrearsDays += 1;
    const severity = Math.min(20, 6 + ic.arrearsDays * 3);
    ic.morale = Math.max(10, ic.morale - severity);
    ic.loyalty = Math.max(15, ic.loyalty - Math.round(severity * 0.8));
    ic.serviceQuality = Math.max(25, ic.serviceQuality - severity);

    const reasons: string[] = [];
    if (shortGold > 0) reasons.push(`欠發銀兩 ${shortGold} 金`);
    if (shortFood > 0) reasons.push(`缺口糧 ${shortFood} 糧`);

    // People actually leave when morale falls low
    if (ic.morale < 60 && ic.staff.maids > 6) {
      const left = Math.min(ic.staff.maids - 6, ic.arrearsDays >= 3 ? 2 : 1);
      ic.staff.maids -= left;
      staffLeft += left;
    }
    if (ic.morale < 52 && ic.staff.artisans > 6) {
      const left = 1;
      ic.staff.artisans -= left;
      staffLeft += left;
    }
    if (ic.morale < 45 && ic.staff.eunuchs > 5) {
      const left = 1;
      ic.staff.eunuchs -= left;
      staffLeft += left;
    }

    complaint = `內帑見底（${reasons.join('、')}，連欠 ${ic.arrearsDays} 日），宮女太監怨聲載道${staffLeft > 0 ? `，已有 ${staffLeft} 人辭宮離去` : ''}！`;
    ic.lastComplaint = complaint;
    warning = `⚠️ ${complaint}`;
    pushInnerLedger(ic, {
      day,
      type: 'expense',
      category: 'arrears',
      gold: 0,
      food: 0,
      note: complaint,
    });
  } else {
    ic.arrearsDays = 0;
    ic.morale = Math.min(100, ic.morale + 3);
    ic.loyalty = Math.min(100, ic.loyalty + 2);
    ic.serviceQuality = Math.min(100, ic.serviceQuality + 3);
    ic.lastComplaint = null;
  }

  ic.lastSettlementDay = day;
  ic.lastDailySummary = {
    day,
    incomeGold: budget.dailyIncomeGold,
    incomeFood: budget.dailyIncomeFood,
    expenseGoldPaid: goldPaid,
    expenseFoodPaid: foodPaid,
    shortGold,
    shortFood,
    netGold: budget.dailyIncomeGold - goldPaid,
    netFood: budget.dailyIncomeFood - foodPaid,
    staffLeft,
  };

  return {
    incomeGold: budget.dailyIncomeGold,
    incomeFood: budget.dailyIncomeFood,
    expenseGoldPaid: goldPaid,
    expenseFoodPaid: foodPaid,
    shortGold,
    shortFood,
    staffLeft,
    complaint,
    warning,
  };
}

export function applyInnerCourtTransfer(
  island: IslandState,
  feudal: FeudalState,
  direction: 'treasury_to_inner' | 'inner_to_treasury',
  goldAmount: number,
  foodAmount: number
): { ok: boolean; notice: string; level: 'success' | 'error' | 'info' } {
  const ic = ensureInnerCourtState(island, feudal);
  const treasury = island.civilization.treasury;
  const g = Math.max(0, Math.round(goldAmount));
  const fd = Math.max(0, Math.round(foodAmount));
  if (g === 0 && fd === 0) {
    return { ok: false, notice: '請輸入有效的調撥金額或糧數。', level: 'error' };
  }

  const day = island.day;
  const hired = (island.civilization.talentMarket?.hired ?? []).filter((t) => !t.arrested);
  const protestMinister =
    hired.find((t) => t.department === 'revenue' || t.department === 'chancellor') ?? hired[0];

  if (direction === 'treasury_to_inner') {
    if (treasury.gold < g || treasury.food < fd) {
      return {
        ok: false,
        notice: `國庫餘額不足，無法調撥 ${g} 金 / ${fd} 糧至內帑。`,
        level: 'error',
      };
    }
    treasury.gold -= g;
    treasury.food -= fd;
    ic.gold += g;
    ic.food += fd;
    ic.totalTransferredFromTreasury += g;

    // Real political consequences: ministers oppose dipping into state funds for the palace!
    const severity = g >= 80 || fd >= 1500 ? 2 : 1;
    const orderDrop = severity === 2 ? 7 : 4;
    const loyaltyDrop = severity === 2 ? 5 : 3;
    feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - orderDrop);
    for (const m of hired) {
      m.loyalty = Math.max(0, (m.loyalty ?? 75) - loyaltyDrop);
    }
    feudal.ledger = [
      {
        id: `led-tr-ic-${day}-${Date.now()}`,
        day,
        type: 'expense' as const,
        category: 'transfer' as const,
        gold: g,
        food: fd,
        note: `奉旨由國庫撥入內帑（朝臣非議，治安 -${orderDrop}%、忠誠 -${loyaltyDrop}%）`,
      },
      ...(feudal.ledger ?? []),
    ].slice(0, 60);
    pushInnerLedger(ic, {
      day,
      type: 'income',
      category: 'transfer',
      gold: g,
      food: fd,
      note: `自戶部國庫挪撥入內帑（${protestMinister ? `${protestMinister.name}等諫阻` : '民心略跌'}）`,
    });

    return {
      ok: true,
      level: 'info',
      notice: `⚠️ 已由「國庫」調撥 ${g} 金、${fd} 糧至「內帑」——${protestMinister ? `「${protestMinister.name}」等朝臣上疏諫阻` : '百官非議'}：治安 -${orderDrop}%、百官忠誠 -${loyaltyDrop}%！`,
    };
  }

  // inner_to_treasury: Emperor donates private purse to help the realm!
  if (ic.gold < g || ic.food < fd) {
    return {
      ok: false,
      notice: `內帑餘額不足，無法捐撥 ${g} 金 / ${fd} 糧至國庫。`,
      level: 'error',
    };
  }
  ic.gold -= g;
  ic.food -= fd;
  treasury.gold += g;
  treasury.food += fd;
  ic.totalDonatedToTreasury += g;

  const orderGain = g >= 50 || fd >= 1000 ? 4 : 2;
  feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + orderGain);
  for (const m of hired) {
    m.loyalty = Math.min(100, (m.loyalty ?? 75) + 2);
  }
  let innerWarning = '';
  if (ic.gold < 20) {
    ic.morale = Math.max(15, ic.morale - 6);
    innerWarning = '（但內帑所餘不多，宮內士氣 -6%）';
  }
  feudal.ledger = [
    {
      id: `led-ic-tr-${day}-${Date.now()}`,
      day,
      type: 'income' as const,
      category: 'transfer' as const,
      gold: g,
      food: fd,
      note: `聖躬發內帑濟國庫（治安 +${orderGain}%、百官感戴）`,
    },
    ...(feudal.ledger ?? []),
  ].slice(0, 60);
  pushInnerLedger(ic, {
    day,
    type: 'expense',
    category: 'transfer',
    gold: g,
    food: fd,
    note: `發內帑濟助戶部國庫${innerWarning}`,
  });

  return {
    ok: true,
    level: 'success',
    notice: `👑 聖恩浩蕩！已自「內帑」撥出 ${g} 金、${fd} 糧濟助「國庫」，治安 +${orderGain}%、百官忠誠 +2%${innerWarning}！`,
  };
}

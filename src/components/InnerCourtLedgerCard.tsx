import React, { useMemo, useState } from 'react';
import {
  computeInnerCourtBudget,
  ensureInnerCourtState,
} from '../shared/innerCourt';
import type { IslandState } from '../shared/types';

interface InnerCourtLedgerCardProps {
  island: IslandState;
  compact?: boolean;
  onTransfer?: (direction: 'treasury_to_inner' | 'inner_to_treasury', gold: number, food: number) => void;
  onAdjustStaff?: (role: 'maids' | 'eunuchs' | 'artisans', delta: number) => void;
}

export const InnerCourtLedgerCard: React.FC<InnerCourtLedgerCardProps> = ({
  island,
  compact = false,
  onTransfer,
  onAdjustStaff,
}) => {
  const [period, setPeriod] = useState<'daily' | 'monthly'>('daily');
  const [transferGold, setTransferGold] = useState(50);
  const [transferFood, setTransferFood] = useState(500);

  const feudal = island.civilization.feudal;
  const treasury = island.civilization.treasury;

  const ic = useMemo(() => ensureInnerCourtState(island, feudal), [island, feudal]);
  const budget = useMemo(() => computeInnerCourtBudget(island, feudal), [island, feudal]);
  const mult = period === 'monthly' ? 30 : 1;
  const periodLabel = period === 'monthly' ? '每月' : '每日';

  const netGold = budget.dailyNetGold * mult;
  const netFood = budget.dailyNetFood * mult;

  return (
    <div
      data-testid="inner-court-ledger-card"
      className="rounded-xl border border-[#D4AF37]/55 bg-[#201711] p-3 space-y-2.5 text-xs"
    >
      {/* Side-by-Side Accounts: 國庫 (戶部) vs 內帑 (內務府) */}
      <div className="grid grid-cols-2 gap-2">
        <div
          data-testid="account-state-treasury"
          className="rounded-xl border border-[#60A5FA]/45 bg-[#121B26] p-2.5 space-y-0.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-[#93C5FD]">🏛️ 國庫（戶部）</span>
            <span className="text-[9px] text-[#7DD3FC]/80">公帑</span>
          </div>
          <div className="text-[13px] font-bold font-mono-num text-[#FDE047]">
            {treasury.gold.toLocaleString()} 金
          </div>
          <div className="text-[11px] font-mono-num text-[#86EFAC]">
            {treasury.food.toLocaleString()} 糧
          </div>
          <div className="text-[9px] text-[#94A3B8] leading-snug">
            稅收・官俸・軍費・道路・城建・賑災
          </div>
        </div>

        <div
          data-testid="account-inner-court"
          className={`rounded-xl border p-2.5 space-y-0.5 ${
            ic.arrearsDays > 0 || ic.gold < budget.dailyExpenseGold
              ? 'border-[#F87171]/70 bg-[#2C1311]'
              : 'border-[#F59E0B]/60 bg-[#281A0E]'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-[#FDE68A]">👑 內帑（內務府）</span>
            <span className="text-[9px] text-[#FCD34D]/85">私庫</span>
          </div>
          <div className="text-[13px] font-bold font-mono-num text-[#FDE047]">
            {ic.gold.toLocaleString()} 金
          </div>
          <div className="text-[11px] font-mono-num text-[#86EFAC]">
            {ic.food.toLocaleString()} 糧
          </div>
          <div className="text-[9px] text-[#D6BE93] leading-snug">
            宮女・太監・工匠・侍衛・御膳修繕
          </div>
        </div>
      </div>

      {/* Morale / Loyalty / Service status */}
      <div className="grid grid-cols-3 gap-1.5 text-center font-mono-num text-[10px]">
        <div className="rounded-lg bg-[#16100C] border border-[#C8A464]/20 py-1 px-1">
          內廷士氣 <strong className={ic.morale < 60 ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}>{ic.morale}%</strong>
        </div>
        <div className="rounded-lg bg-[#16100C] border border-[#C8A464]/20 py-1 px-1">
          宮人忠誠 <strong className={ic.loyalty < 60 ? 'text-[#FCA5A5]' : 'text-[#FDE68A]'}>{ic.loyalty}%</strong>
        </div>
        <div className="rounded-lg bg-[#16100C] border border-[#C8A464]/20 py-1 px-1">
          服務效率 <strong className={ic.serviceQuality < 65 ? 'text-[#FDBA74]' : 'text-[#7DD3FC]'}>{ic.serviceQuality}%</strong>
        </div>
      </div>

      {ic.lastComplaint && (
        <div
          data-testid="inner-court-complaint"
          className="rounded-lg bg-[#450A0A]/90 border border-[#EF4444]/65 px-2.5 py-1.5 text-[11px] text-[#FECACA]"
        >
          ⚠️ {ic.lastComplaint}
        </div>
      )}

      {/* Daily vs Monthly Toggle */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="font-bold text-[#FDE68A] text-[11px]">
          內務府{periodLabel}結算表（嚴禁與國庫混帳）
        </div>
        <div className="flex rounded-lg overflow-hidden border border-[#C8A464]/40 text-[10px] font-bold">
          <button
            type="button"
            data-testid="inner-court-toggle-daily"
            onClick={() => setPeriod('daily')}
            className={`px-2 py-0.5 cursor-pointer ${
              period === 'daily' ? 'bg-[#B45309] text-[#FFFBEB]' : 'bg-[#17110D] text-[#CBB38A]'
            }`}
          >
            每日
          </button>
          <button
            type="button"
            data-testid="inner-court-toggle-monthly"
            onClick={() => setPeriod('monthly')}
            className={`px-2 py-0.5 cursor-pointer ${
              period === 'monthly' ? 'bg-[#B45309] text-[#FFFBEB]' : 'bg-[#17110D] text-[#CBB38A]'
            }`}
          >
            每月(×30)
          </button>
        </div>
      </div>

      {/* Income Sources (Historical) */}
      <div className="rounded-lg bg-[#151E18] border border-[#52B788]/30 p-2 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-bold text-[#86EFAC]">
          <span>＋ 內帑{periodLabel}收入來源（皇莊・貢品・作坊・專辦）</span>
          <span className="font-mono-num">
            +{budget.dailyIncomeGold * mult}金 / +{budget.dailyIncomeFood * mult}糧
          </span>
        </div>
        {budget.incomeLines.map((line) => (
          <div
            key={line.id}
            className="flex items-center justify-between gap-2 text-[10px] border-t border-[#52B788]/15 pt-0.5"
          >
            <div className="min-w-0">
              <span className="text-[#DCFCE7] font-medium">{line.label}</span>
              {!compact && <span className="text-[#94B8A1] ml-1">({line.note})</span>}
            </div>
            <span className="font-mono-num text-[#86EFAC] shrink-0">
              +{line.dailyGold * mult}金{line.dailyFood > 0 ? ` +${line.dailyFood * mult}糧` : ''}
            </span>
          </div>
        ))}
      </div>

      {/* Expense Breakdown (Headcount-driven) */}
      <div className="rounded-lg bg-[#241413] border border-[#F87171]/30 p-2 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-bold text-[#FCA5A5]">
          <span>－ 內廷{periodLabel}開支（由內帑支付，非國庫）</span>
          <span className="font-mono-num">
            -{budget.dailyExpenseGold * mult}金 / -{budget.dailyExpenseFood * mult}糧
          </span>
        </div>
        {budget.expenseLines.map((line) => {
          const adjustableRole =
            line.id === 'maids' || line.id === 'eunuchs' || line.id === 'artisans'
              ? line.id
              : null;
          return (
            <div
              key={line.id}
              className="flex items-center justify-between gap-2 text-[10px] border-t border-[#F87171]/15 pt-0.5"
            >
              <div className="min-w-0 flex items-center gap-1 flex-wrap">
                <span className="text-[#FEE2E2] font-medium">{line.label}</span>
                {line.id !== 'palace_upkeep' && (
                  <span className="text-[#D4A5A5] font-mono-num">
                    {line.headcount}人×({line.unitDailyGold}金/{line.unitDailyFood}糧)
                  </span>
                )}
                {onAdjustStaff && adjustableRole && (
                  <span className="inline-flex items-center gap-0.5 ml-1">
                    <button
                      type="button"
                      onClick={() => onAdjustStaff(adjustableRole, -2)}
                      className="px-1 rounded bg-[#3B1D1B] hover:bg-[#5A2926] text-[#FECACA] text-[9px] cursor-pointer"
                    >
                      -2
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustStaff(adjustableRole, 2)}
                      className="px-1 rounded bg-[#1F3A2A] hover:bg-[#2B523B] text-[#BBF7D0] text-[9px] cursor-pointer"
                    >
                      +2
                    </button>
                  </span>
                )}
              </div>
              <span className="font-mono-num text-[#FCA5A5] shrink-0">
                -{line.dailyGold * mult}金 / -{line.dailyFood * mult}糧
              </span>
            </div>
          );
        })}
      </div>

      {/* Net Row */}
      <div className="flex items-center justify-between rounded-lg bg-[#16100C] border border-[#D4AF37]/35 px-2.5 py-1.5 text-[11px] font-bold font-mono-num">
        <span className="text-[#FDE68A]">內帑{periodLabel}淨收支</span>
        <span className={netGold >= 0 && netFood >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
          {netGold >= 0 ? `+${netGold}` : netGold}金 / {netFood >= 0 ? `+${netFood}` : netFood}糧
        </span>
      </div>

      {/* Deliberate Transfer Controls (with real political consequences!) */}
      {onTransfer && (
        <div className="rounded-lg bg-[#1A1410] border border-[#C8A464]/35 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-bold text-[#FDE68A]">⚖️ 刻意調撥（有政治代價，絕非免費混用）</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="flex items-center gap-1 bg-[#120E0B] rounded px-2 py-1 border border-[#C8A464]/25">
              <span className="text-[#CBB38A] shrink-0">金</span>
              <input
                type="number"
                min={0}
                max={1000}
                step={10}
                value={transferGold}
                onChange={(e) => setTransferGold(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-transparent text-[#FDE047] font-mono-num focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1 bg-[#120E0B] rounded px-2 py-1 border border-[#C8A464]/25">
              <span className="text-[#CBB38A] shrink-0">糧</span>
              <input
                type="number"
                min={0}
                max={10000}
                step={100}
                value={transferFood}
                onChange={(e) => setTransferFood(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-transparent text-[#86EFAC] font-mono-num focus:outline-none"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="transfer-treasury-to-inner-btn"
              onClick={() => onTransfer('treasury_to_inner', transferGold, transferFood)}
              className="py-1.5 px-2 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#FCA5A5]/50 text-[#FEE2E2] text-[10px] font-bold cursor-pointer"
            >
              國庫 → 內帑（官諫・治安忠誠↓）
            </button>
            <button
              type="button"
              data-testid="transfer-inner-to-treasury-btn"
              onClick={() => onTransfer('inner_to_treasury', transferGold, transferFood)}
              className="py-1.5 px-2 rounded-lg bg-[#166534] hover:bg-[#15803D] border border-[#86EFAC]/50 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
            >
              內帑 → 國庫（濟國・治安忠誠↑）
            </button>
          </div>
        </div>
      )}

      {/* Recent Inner Court Ledger */}
      {!compact && ic.ledger && ic.ledger.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-bold text-[#FDE68A]">內務府帳簿（最近 {Math.min(6, ic.ledger.length)} 筆）</div>
          <div className="space-y-0.5 max-h-32 overflow-y-auto pr-0.5 text-[10px]">
            {ic.ledger.slice(0, 6).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 bg-[#140F0B] rounded px-2 py-1 border border-[#C8A464]/15"
              >
                <span className="text-[#D8C4A0] truncate">
                  D{entry.day}・{entry.note}
                </span>
                <span
                  className={`font-mono-num font-bold shrink-0 ${
                    entry.type === 'income' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {entry.type === 'income' ? '+' : '-'}
                  {entry.gold}金{entry.food > 0 ? ` ${entry.food}糧` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

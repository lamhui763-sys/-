import React, { useMemo, useState } from 'react';
import {
  computeTalentBonuses,
  ensureTalentMarket,
  getDirectorEffectiveBonus,
  MINISTRY_ORDER,
  TALENT_DEPARTMENT_ORDER,
  TALENT_DEPARTMENTS,
  TALENT_RARITY_META,
  TALENT_REFRESH_COST_FOOD,
  TALENT_REFRESH_COST_GOLD,
} from '../shared/talent';
import {
  ensureFeudalState,
  TALENT_RANK_META,
  TALENT_RANK_ORDER,
} from '../shared/feudal';
import type { IslandState, Player, TalentDepartmentId } from '../shared/types';

export type TalentTab = 'market' | 'manage' | 'departments';
export type TalentCategoryFilter = 'all' | 'chancellor' | 'ministry' | 'bureau';

interface TalentMarketPanelProps {
  island: IslandState;
  me: Player;
  initialTab?: TalentTab;
  initialFilter?: TalentCategoryFilter;
  onClose: () => void;
  onRefreshMarket: () => void;
  onHireTalent: (talentId: string) => void;
  onAppointDirector: (talentId: string, department: TalentDepartmentId) => void;
  onUnassignDirector: (department: TalentDepartmentId) => void;
  onFireTalent: (talentId: string) => void;
  onPromoteTalent?: (talentId: string) => void;
  onDemoteTalent?: (talentId: string) => void;
  onTreatTalent?: (talentId: string) => void;
  onSetHeir?: (talentId: string | null) => void;
  onTransferTalent?: (talentId: string, department: TalentDepartmentId) => void;
}

export const TalentMarketPanel: React.FC<TalentMarketPanelProps> = ({
  island,
  me,
  initialTab = 'market',
  initialFilter = 'all',
  onClose,
  onRefreshMarket,
  onHireTalent,
  onAppointDirector,
  onUnassignDirector,
  onFireTalent,
  onPromoteTalent,
  onDemoteTalent,
  onTreatTalent,
  onSetHeir,
  onTransferTalent,
}) => {
  const [tab, setTab] = useState<TalentTab>(initialTab);
  const [categoryFilter, setCategoryFilter] = useState<TalentCategoryFilter>(initialFilter);
  const [deptSelections, setDeptSelections] = useState<Record<string, TalentDepartmentId>>({});

  const market = useMemo(() => ensureTalentMarket(island), [island]);
  const feudal = useMemo(() => ensureFeudalState(island), [island]);
  const bonuses = useMemo(() => computeTalentBonuses(market), [market]);
  const treasury = island.civilization.treasury;

  const totalGold = treasury.gold + me.inventory.gold;
  const totalFood = treasury.food + me.inventory.food;
  const totalWood = treasury.wood + me.inventory.wood;

  const canRefresh = totalGold >= TALENT_REFRESH_COST_GOLD || totalFood >= TALENT_REFRESH_COST_FOOD;

  const dailyPayrollSummary = useMemo(() => {
    let gold = 0;
    let food = 0;
    for (const tal of market.hired) {
      const isDir = Object.values(market.directors).includes(tal.id);
      if (isDir) {
        gold += tal.dailySalaryGold;
        food += tal.dailySalaryFood;
      } else {
        food += Math.max(4, Math.floor(tal.dailySalaryFood * 0.5));
      }
    }
    return { gold, food };
  }, [market.directors, market.hired]);

  const deptBonusValue = (dept: TalentDepartmentId): number => {
    switch (dept) {
      case 'chancellor': return bonuses.chancellorPct;
      case 'personnel': return bonuses.personnelPct;
      case 'revenue': return bonuses.revenuePct;
      case 'rites': return bonuses.ritesPct;
      case 'war': return bonuses.warPct;
      case 'justice': return bonuses.justicePct;
      case 'works': return bonuses.worksPct;
      case 'agriculture': return bonuses.agriculturePct;
      case 'mining': return bonuses.miningPct;
      case 'building': return bonuses.buildingPct;
      case 'cooking': return bonuses.cookingPct;
      case 'military': return bonuses.militaryPct;
      case 'trade': return bonuses.tradePct;
      case 'fishery': return bonuses.fisheryPct;
      case 'science': return bonuses.sciencePct;
      case 'naval': return bonuses.navalPct;
    }
  };

  const filteredCandidates = useMemo(() => {
    if (categoryFilter === 'all') return market.candidates;
    return market.candidates.filter((c) => {
      const cat = TALENT_DEPARTMENTS[c.department]?.category ?? 'bureau';
      return cat === categoryFilter;
    });
  }, [market.candidates, categoryFilter]);

  const renderStatChips = (stats: Record<string, number>, primaryDept: TalentDepartmentId) => {
    const deptMeta = TALENT_DEPARTMENTS[primaryDept];
    if (deptMeta?.category === 'chancellor' || deptMeta?.category === 'ministry') {
      return (
        <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num bg-[#120E0D] rounded-lg px-2 py-1.5 border border-[#D9C7A3]/10">
          <span className="text-[#FDE047]">主 {stats[primaryDept] ?? 70}</span>
          <span className="text-[#93C5FD]">吏 {stats.personnel ?? 45}</span>
          <span className="text-[#FCD34D]">戶 {stats.revenue ?? 45}</span>
          <span className="text-[#F9A8D4]">禮 {stats.rites ?? 45}</span>
          <span className="text-[#FCA5A5]">兵 {stats.war ?? 45}</span>
          <span className="text-[#C4B5FD]">刑 {stats.justice ?? 45}</span>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num bg-[#120E0D] rounded-lg px-2 py-1.5 border border-[#D9C7A3]/10">
        <span className="text-[#FDE047]">主 {stats[primaryDept] ?? 60}</span>
        <span className="text-[#86EFAC]">農 {stats.agriculture ?? 30}</span>
        <span className="text-[#FCD34D]">礦 {stats.mining ?? 30}</span>
        <span className="text-[#FDBA74]">建 {stats.building ?? 30}</span>
        <span className="text-[#FCA5A5]">軍 {stats.military ?? 30}</span>
        <span className="text-[#7DD3FC]">貿 {stats.trade ?? 30}</span>
      </div>
    );
  };

  return (
    <div
      data-testid="talent-market-backdrop"
      className="fixed inset-0 z-30 flex items-end md:items-center justify-center bg-[#0C0A09]/55 md:p-4 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="人才市場"
        data-testid="talent-market-panel"
        className="hud-surface-warm w-full md:max-w-4xl max-h-[84vh] md:max-h-[86vh] rounded-t-2xl md:rounded-2xl border border-[#D99B38]/45 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="px-4 py-3 border-b border-[#D9C7A3]/20 flex items-center justify-between gap-2 shrink-0 bg-[#1B1512]">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-bold text-[#FDE047] flex items-center gap-2 truncate">
              <span>🧑‍💼 人才市場 · 三省六部與司局</span>
              <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-[#2A2013] border border-[#F6C445]/35 text-[#F6C445]">
                六部 {bonuses.ministryActiveCount}/6 · 總在任 {bonuses.activeCount}
              </span>
            </h2>
            <p className="text-[11px] text-[#C4B28F] truncate mt-0.5">
              可招募宰相、六部尚書及附屬司局專才 · 第 {market.lastRefreshDay} 天批次
            </p>
          </div>
          <button
            type="button"
            data-testid="talent-market-close-btn"
            onClick={onClose}
            aria-label="關閉人才市場"
            className="px-3 py-1.5 rounded-xl bg-[#3A221D] hover:bg-[#4F2D27] border border-[#FCA5A5]/45 text-[#FECACA] text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
          >
            關閉
          </button>
        </div>

        {/* Sub-bar: Treasury summary + Tabs */}
        <div className="px-4 py-2 border-b border-[#D9C7A3]/15 bg-[#15110F] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll">
            {(
              [
                ['market', `市場招募 (${market.candidates.length})`],
                ['manage', `人才管理 (${market.hired.length})`],
                ['departments', `官職總覽 (${TALENT_DEPARTMENT_ORDER.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`talent-tab-${id}`}
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  tab === id
                    ? 'bg-[#D99B38] text-[#16110E]'
                    : 'bg-[#241D1A] text-[#C4B28F] hover:text-[#EFE3C8]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num text-[#EFE3C8]">
            <span className="text-[#FDE047]">金 {treasury.gold}{me.inventory.gold > 0 ? `+${me.inventory.gold}` : ''}</span>
            <span className="text-[#86EFAC]">糧 {treasury.food}</span>
            <span className="text-[#D9C7A3]">木 {treasury.wood}</span>
            <span className="text-[#C4B28F]">
              日薪 ≈ 金{dailyPayrollSummary.gold}/糧{dailyPayrollSummary.food}
            </span>
          </div>
        </div>

        {/* Payroll warning or live auto-effect strip */}
        {(market.lastPayrollWarning || feudal.lastWarning || market.lastAutoLog) && (
          <div className="px-4 py-1.5 border-b border-[#D9C7A3]/10 space-y-1 shrink-0 bg-[#14100E]">
            {(market.lastPayrollWarning || feudal.lastWarning) && (
              <div
                data-testid="talent-payroll-warning"
                className="text-[11px] font-semibold text-[#FECACA] bg-[#450A0A]/80 border border-[#F87171]/50 rounded-lg px-2.5 py-1"
              >
                ⚠️ {market.lastPayrollWarning || feudal.lastWarning}
              </div>
            )}
            {market.lastAutoLog && (
              <div className="text-[11px] text-[#BAE6FD] truncate" title={market.lastAutoLog}>
                ⚙️ 官員執行：{market.lastAutoLog}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scroll p-3 md:p-4 space-y-3">
          {tab === 'market' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1A1512] rounded-xl border border-[#D9C7A3]/15 px-3 py-2">
                <div className="text-xs text-[#D9C7A3]">
                  每日自動刷新一批人才；可用 <strong className="text-[#FDE047]">{TALENT_REFRESH_COST_GOLD} 金礦</strong> 或 <strong className="text-[#86EFAC]">{TALENT_REFRESH_COST_FOOD} 糧食</strong> 立即刷新。
                </div>
                <button
                  type="button"
                  data-testid="talent-refresh-btn"
                  disabled={!canRefresh}
                  onClick={onRefreshMarket}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                    canRefresh
                      ? 'bg-[#355E72] hover:bg-[#41728A] text-white'
                      : 'bg-[#26201D] text-[#8A7D6B] cursor-not-allowed'
                  }`}
                >
                  🔄 刷新市場（{TALENT_REFRESH_COST_GOLD}金 / {TALENT_REFRESH_COST_FOOD}糧）
                </button>
              </div>

              {/* Classification filter chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-0.5">
                {(
                  [
                    ['all', `全部 (${market.candidates.length})`],
                    ['chancellor', '👑 宰相大才'],
                    ['ministry', '🏛️ 六部尚書 (吏戶禮兵刑工)'],
                    ['bureau', '⚙️ 附屬司局專才'],
                  ] as const
                ).map(([fid, label]) => (
                  <button
                    key={fid}
                    type="button"
                    data-testid={`talent-filter-${fid}`}
                    onClick={() => setCategoryFilter(fid)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border ${
                      categoryFilter === fid
                        ? 'bg-[#D99B38] border-[#FDE047] text-[#16110E]'
                        : 'bg-[#1A1512] border-[#D9C7A3]/20 text-[#C4B28F] hover:text-[#EFE3C8]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredCandidates.length === 0 ? (
                <div className="text-center py-8 text-sm text-[#C4B28F]">
                  此分類暫無待招人才，可切換「全部」或點擊「刷新市場」延攬新賢。
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredCandidates.map((cand) => {
                    const dept = TALENT_DEPARTMENTS[cand.department];
                    const rarityMeta = TALENT_RARITY_META[cand.rarity];
                    const canPayGold = totalGold >= cand.hireCostGold;
                    const canPaySupplies = totalFood >= cand.hireCostFood && totalWood >= cand.hireCostWood;
                    const canHire = canPayGold || canPaySupplies;
                    const currentDirId = market.directors[cand.department];

                    return (
                      <div
                        key={cand.id}
                        data-testid={`talent-card-${cand.id}`}
                        className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#27201B] border border-[#D9C7A3]/25 flex items-center justify-center text-xl shrink-0">
                              {cand.avatar}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-bold text-[#EFE3C8]">{cand.name}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${rarityMeta.badgeClass}`}>
                                  {rarityMeta.label} {'★'.repeat(cand.stars)}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#27201B] border border-[#D99B38]/40 text-[#FDE047] font-semibold">
                                  {dept.roleBadge}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#C4B28F] flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span>{cand.title}</span>
                                <span>·</span>
                                <span style={{ color: dept.color }} className="font-semibold">
                                  適合：{dept.icon} {dept.name}
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono-num font-bold text-[#86EFAC] bg-[#16291D] border border-[#52B788]/40 px-2 py-0.5 rounded shrink-0">
                            +{cand.bonusPct}%
                          </span>
                        </div>

                        {renderStatChips(cand.stats, cand.department)}

                        <div className="text-[11px] text-[#D9C7A3] leading-snug">
                          <div>主管效果：{dept.primaryEffectLabel} <strong className="text-[#86EFAC]">+{cand.bonusPct}%</strong></div>
                          <div className="text-[#7DD3FC]">政務職能：{cand.autoSkillLabel}</div>
                          {dept.parentLabel && (
                            <div className="text-[#FDE047]">體制歸屬：{dept.parentLabel}</div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#D9C7A3]/10 mt-auto">
                          <div className="text-[11px] font-mono-num leading-tight">
                            <div className="text-[#EFE3C8]">
                              招募：<span className="text-[#FDE047]">{cand.hireCostGold}金</span> 或 <span className="text-[#86EFAC]">{cand.hireCostFood}糧</span>+<span className="text-[#D9C7A3]">{cand.hireCostWood}木</span>
                            </div>
                            <div className="text-[#C4B28F]">
                              日薪：{cand.dailySalaryGold > 0 ? `${cand.dailySalaryGold}金或` : ''}{cand.dailySalaryFood}糧/天
                              {!currentDirId && <span className="text-[#86EFAC] ml-1">· 招募即上任</span>}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid="hire-talent-btn"
                            disabled={!canHire}
                            onClick={() => onHireTalent(cand.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                              canHire
                                ? 'bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB]'
                                : 'bg-[#26201D] text-[#8A7D6B] cursor-not-allowed'
                            }`}
                          >
                            {canPayGold ? `招募 (${cand.hireCostGold}金)` : canPaySupplies ? '招募 (付糧木)' : '資源不足'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'manage' && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 px-3 py-2 text-xs text-[#D9C7A3]">
                已招募 <strong className="text-[#FDE047]">{market.hired.length}</strong> 位人才（在任主管 <strong className="text-[#86EFAC]">{bonuses.activeCount}</strong> 位，待命 <strong className="text-[#BAE6FD]">{Math.max(0, market.hired.length - bonuses.activeCount)}</strong> 位）。同一部門同時只有 1 位主管，更換時舊主管自動轉為待命。
              </div>

              {market.hired.length === 0 ? (
                <div className="text-center py-8 text-sm text-[#C4B28F]">
                  尚未招募任何人才，請先前往「市場招募」挑選宰相或六部主管！
                </div>
              ) : (
                <div className="space-y-2">
                  {market.hired.map((tal) => {
                    const activeDept = (Object.entries(market.directors).find(([, id]) => id === tal.id)?.[0] ?? null) as TalentDepartmentId | null;
                    const selectedDept = deptSelections[tal.id] ?? activeDept ?? tal.department;
                    const effectivePct = getDirectorEffectiveBonus(tal, selectedDept);
                    const rarityMeta = TALENT_RARITY_META[tal.rarity];
                    const rank = tal.rank ?? 'clerk';
                    const rankIdx = TALENT_RANK_ORDER.indexOf(rank);
                    const rankMeta = TALENT_RANK_META[rank];
                    const age = tal.age ?? 28;
                    const health = tal.health ?? 90;
                    const loyalty = tal.loyalty ?? 78;
                    const reviewScore = tal.reviewScore ?? Math.round((tal.stats[tal.department] ?? 65) * 0.6 + loyalty * 0.4);
                    const isHeir = feudal.heirId === tal.id;
                    const isSlowdown = loyalty < 45;
                    const activeMeta = activeDept ? TALENT_DEPARTMENTS[activeDept] : null;

                    return (
                      <div
                        key={tal.id}
                        data-testid={`hired-talent-${tal.id}`}
                        className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-2xl">{tal.avatar}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-bold text-[#EFE3C8]">{tal.name}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded border ${rarityMeta.badgeClass}`}>
                                  {'★'.repeat(tal.stars)}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#27201B] border border-[#D99B38]/40 text-[#FDE047] font-semibold">
                                  {rankMeta.label}
                                </span>
                                {isHeir && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#422006] border border-[#FDE047]/60 text-[#FDE047] font-bold">
                                    👑 繼承人
                                  </span>
                                )}
                                {activeMeta ? (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#163022] border border-[#52B788]/50 text-[#86EFAC] font-semibold">
                                    在任 · {activeMeta.name}
                                    {activeMeta.parentLabel ? `（${activeMeta.parentLabel}）` : ''}
                                  </span>
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1E293B] border border-[#64748B]/40 text-[#CBD5E1]">
                                    待命中（半薪）
                                  </span>
                                )}
                                {tal.sick && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#450A0A] border border-[#FCA5A5]/50 text-[#FECACA]">
                                    🤒 抱恙
                                  </span>
                                )}
                                {(tal.unpaidDays ?? 0) > 0 && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#450A0A] border border-[#F87171]/50 text-[#FECACA]">
                                    欠薪 {tal.unpaidDays} 天
                                  </span>
                                )}
                                {isSlowdown && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#451A03] border border-[#F59E0B]/50 text-[#FDE68A]">
                                    ⚠️ 怠工 50%
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#C4B28F] mt-0.5 flex flex-wrap gap-x-2">
                                <span>專長：{TALENT_DEPARTMENTS[tal.department].icon} {TALENT_DEPARTMENTS[tal.department].name}</span>
                                <span className="font-mono-num">年齡 {age}</span>
                                <span className={`font-mono-num ${health < 60 ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}`}>健康 {health}%</span>
                                <span className={`font-mono-num ${loyalty < 45 ? 'text-[#FCA5A5]' : loyalty < 65 ? 'text-[#FDE047]' : 'text-[#86EFAC]'}`}>忠誠 {loyalty}%</span>
                                <span className="font-mono-num text-[#7DD3FC]">考核 {reviewScore}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#D9C7A3]/10">
                          <select
                            aria-label="選擇指派部門"
                            value={selectedDept}
                            onChange={(e) =>
                              setDeptSelections((prev) => ({
                                ...prev,
                                [tal.id]: e.target.value as TalentDepartmentId,
                              }))
                            }
                            className="bg-[#120E0D] border border-[#D9C7A3]/25 rounded-lg px-2 py-1 text-xs text-[#EFE3C8]"
                          >
                            <optgroup label="── 朝廷三省宰相 ──">
                              <option value="chancellor">
                                👑 宰相 / 首輔{tal.department === 'chancellor' ? ' (專長)' : ' (跨部70%)'}
                              </option>
                            </optgroup>
                            <optgroup label="── 朝廷六部尚書 ──">
                              {MINISTRY_ORDER.map((m) => (
                                <option key={m} value={m}>
                                  {TALENT_DEPARTMENTS[m].icon} {TALENT_DEPARTMENTS[m].name}
                                  {m === tal.department ? ' (專長)' : ' (跨部70%)'}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="── 附屬司局專才 ──">
                              {TALENT_DEPARTMENT_ORDER.filter(
                                (d) => TALENT_DEPARTMENTS[d].category === 'bureau'
                              ).map((d) => (
                                <option key={d} value={d}>
                                  {TALENT_DEPARTMENTS[d].icon} {TALENT_DEPARTMENTS[d].name}
                                  {d === tal.department ? ' (專長)' : ' (跨部70%)'}
                                </option>
                              ))}
                            </optgroup>
                          </select>

                          {activeDept && selectedDept !== activeDept && onTransferTalent ? (
                            <button
                              type="button"
                              data-testid={`transfer-talent-btn-${tal.id}`}
                              disabled={(tal.lastTransferDay ?? -99) >= island.day}
                              onClick={() => onTransferTalent(tal.id, selectedDept)}
                              className={`px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${
                                (tal.lastTransferDay ?? -99) >= island.day
                                  ? 'bg-[#26201D] border-[#D9C7A3]/15 text-[#8A7D6B] cursor-not-allowed'
                                  : 'bg-[#1E3A8A] hover:bg-[#1D4ED8] border-[#93C5FD]/50 text-[#DBEAFE] cursor-pointer'
                              }`}
                            >
                              {(tal.lastTransferDay ?? -99) >= island.day
                                ? '調任冷卻中 (明日可調)'
                                : `🔄 調任 (20糧 · +${effectivePct}%)`}
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid={`appoint-talent-btn-${tal.id}`}
                              onClick={() => onAppointDirector(tal.id, selectedDept)}
                              className="px-2.5 py-1 rounded-lg bg-[#2B4C35] hover:bg-[#366143] border border-[#6EE7B7]/40 text-[#D1FAE5] text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              {activeDept === selectedDept ? `續任 (+${effectivePct}%)` : `任命 (+${effectivePct}%)`}
                            </button>
                          )}

                          {onPromoteTalent && rankIdx < TALENT_RANK_ORDER.length - 1 && (
                            <button
                              type="button"
                              onClick={() => onPromoteTalent(tal.id)}
                              className="px-2 py-1 rounded-lg bg-[#422006] hover:bg-[#5B2C0A] border border-[#F6C445]/45 text-[#FDE047] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              升職
                            </button>
                          )}

                          {onDemoteTalent && rankIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => onDemoteTalent(tal.id)}
                              className="px-2 py-1 rounded-lg bg-[#26201D] hover:bg-[#342C27] border border-[#D9C7A3]/25 text-[#D9C7A3] text-xs cursor-pointer whitespace-nowrap"
                            >
                              降職
                            </button>
                          )}

                          {onTreatTalent && (tal.sick || health < 90) && (
                            <button
                              type="button"
                              onClick={() => onTreatTalent(tal.id)}
                              className="px-2 py-1 rounded-lg bg-[#164E63] hover:bg-[#1E6680] border border-[#38BDF8]/45 text-[#E0F2FE] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              醫治
                            </button>
                          )}

                          {onSetHeir && (
                            <button
                              type="button"
                              onClick={() => onSetHeir(isHeir ? null : tal.id)}
                              className={`px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                isHeir
                                  ? 'bg-[#D99B38] border-[#FDE047] text-[#16110E]'
                                  : 'bg-[#26201D] hover:bg-[#342C27] border-[#D99B38]/35 text-[#FDE047]'
                              }`}
                            >
                              {isHeir ? '取消繼承' : '設為繼承人'}
                            </button>
                          )}

                          {activeDept && (
                            <button
                              type="button"
                              onClick={() => onUnassignDirector(activeDept)}
                              className="px-2 py-1 rounded-lg bg-[#26201D] hover:bg-[#342C27] border border-[#D9C7A3]/25 text-[#D9C7A3] text-xs cursor-pointer whitespace-nowrap"
                            >
                              卸任
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onFireTalent(tal.id)}
                            className="ml-auto px-2 py-1 rounded-lg bg-[#3A1C1A] hover:bg-[#522724] border border-[#FCA5A5]/40 text-[#FECACA] text-xs cursor-pointer whitespace-nowrap"
                          >
                            解僱
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'departments' && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/30 px-3 py-2 text-xs text-[#EFE3C8] leading-relaxed">
                <strong className="text-[#FDE047]">朝廷疊加架構：</strong>
                宰相統籌六部（目前協調倍率 <strong className="text-[#86EFAC]">{Math.round(bonuses.chancellorCoordMult * 100)}%</strong>），六部與附屬司局（如<strong>戶部·司農司</strong>）並肩運作，並與奴隸 ({island.civilization.slaves})、高級督導 ({island.civilization.seniorOverseers}) 完全疊加。
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {TALENT_DEPARTMENT_ORDER.map((deptId) => {
                  const meta = TALENT_DEPARTMENTS[deptId];
                  const dir = bonuses.directorsByDept[deptId];
                  const pct = deptBonusValue(deptId);

                  return (
                    <div
                      key={deptId}
                      data-testid={`dept-card-${deptId}`}
                      className={`rounded-xl p-3 border flex flex-col gap-1.5 ${
                        dir
                          ? 'bg-[#17241D] border-[#52B788]/45'
                          : 'bg-[#1A1512] border-[#D9C7A3]/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold" style={{ color: meta.color }}>
                          {meta.icon} {meta.name}
                        </span>
                        <span className={`text-[11px] font-mono-num font-bold px-1.5 py-0.5 rounded ${
                          dir ? 'bg-[#163022] text-[#86EFAC]' : 'bg-[#26201D] text-[#A89B86]'
                        }`}>
                          {dir ? `+${pct}%` : '空缺'}
                        </span>
                      </div>

                      {dir ? (
                        <div className="flex items-center gap-1.5 text-xs text-[#EFE3C8] flex-wrap">
                          <span>{dir.avatar}</span>
                          <span className="font-semibold">{dir.name}</span>
                          <span className="text-[#FDE047] text-[10px]">{'★'.repeat(dir.stars)}</span>
                          <span className="text-[10px] text-[#7DD3FC]">忠誠 {dir.loyalty ?? 78}%</span>
                        </div>
                      ) : (
                        <div className="text-xs text-[#8A7D6B]">尚未任命主管</div>
                      )}

                      <div className="text-[11px] text-[#C4B28F] leading-snug">{meta.autoEffectLabel}</div>
                      <div className="text-[10px] text-[#93C5FD] mt-auto pt-1 border-t border-[#D9C7A3]/10">
                        {meta.parentLabel ? `${meta.parentLabel} · ` : ''}聯動：{meta.relatedPanel}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

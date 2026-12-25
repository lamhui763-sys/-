import React, { useEffect, useMemo, useState } from 'react';
import {
  COMMONER_HOUSING_TIERS,
  COURT_POLICIES,
  COURT_POLICY_ORDER,
  ensureFeudalState,
  getDailySalaryEstimate,
  getDailyTaxEstimate,
  getFeudalGuideSteps,
  getHousingCapacity,
  getLedgerSummary,
  getMarketBatchQuote,
  getRoadBonuses,
  getTotalCommonerPopulation,
  getWorksBuildCostMultiplier,
  LAW_LEVEL_META,
  MARKET_ITEM_META,
  MARKET_ITEM_ORDER,
  OFFICIAL_HOUSING_TIERS,
  ROAD_TIERS,
  scaleBuildCost,
  TALENT_RANK_META,
  TALENT_RANK_ORDER,
  TAX_RATE_META,
  WATERWORKS_TIERS,
} from '../shared/feudal';
import {
  CabinetAndPriceView,
  MinistersAndSpyView,
  type GovernanceCallbacks,
} from './FeudalGovernanceViews';
import { checkEraAdvancement, computeIslandDefensePower, ERA_DEFINITIONS } from '../shared/rules';
import {
  computeTalentBonuses,
  ensureTalentMarket,
  getDirectorEffectiveBonus,
  MINISTRY_ORDER,
  TALENT_DEPARTMENTS,
} from '../shared/talent';
import {
  computeMilitarySummary,
  getCanalAggregateBonuses,
  getRealPopulationSummary,
} from '../shared/systems';
import { ensureInnerCourtState } from '../shared/innerCourt';
import { InnerCourtLedgerCard } from './InnerCourtLedgerCard';
import type {
  CourtPolicyId,
  CustomDepartmentDuty,
  FeudalRebellionChoice,
  IslandState,
  LawLevelId,
  MarketItemKey,
  MemorialKind,
  MilitaryUnitCounts,
  MilitaryUnitId,
  MinistryId,
  OutpostDiplomacy,
  TaxRateId,
  TechId,
} from '../shared/types';
import type { TalentCategoryFilter } from './TalentMarketPanel';
import {
  CitiesAndFortressesView,
  FarmingAndLivestockView,
  MemorialInboxView,
  RebellionCrisisBanner,
} from './FeudalExpansionViews';
import {
  CustomDeptsAndRequestsView,
  MilitaryAndGeneralsView,
  RegencyAuthorityBar,
  ScaledPopulationSection,
  TechTreeView,
} from './FeudalNewSystemsViews';

export type FeudalTab =
  | 'court'
  | 'depts'
  | 'military'
  | 'tech'
  | 'memorials'
  | 'cabinet'
  | 'spy'
  | 'empire'
  | 'farming'
  | 'market'
  | 'housing'
  | 'treasury'
  | 'population'
  | 'order'
  | 'guide';

interface FeudalHubPanelProps extends GovernanceCallbacks {
  island: IslandState;
  initialTab?: FeudalTab;
  onClose: () => void;
  onOpenTalentMarket?: (filter?: TalentCategoryFilter) => void;
  onOpenWorldMap?: () => void;
  onMarketTrade: (item: MarketItemKey, side: 'buy' | 'sell', amount: number) => void;
  onBuildHousing: (kind: 'commoner' | 'official', action: 'build' | 'upgrade') => void;
  onUpgradeRoad: () => void;
  onSetTaxRate: (rate: TaxRateId) => void;
  onCollectTax?: () => void;
  onRunDailySettlement: () => void;
  onSetLawLevel: (level: LawLevelId) => void;
  onUpgradePrison: () => void;
  onUpgradeWall: () => void;
  onRecruitArmy: (count: number) => void;
  onSetOutpostDiplomacy: (outpostId: string, diplomacy: OutpostDiplomacy) => void;
  onSetCourtPolicy?: (policyId: CourtPolicyId) => void;
  onMenxiaReview?: (approve: boolean) => void;
  onConductPersonnelReview?: () => void;
  onHoldRitesAction?: (action: 'ceremony' | 'education' | 'festival') => void;
  onDrillArmy?: () => void;
  onConductInterrogation?: () => void;
  onUpgradeWaterworks?: () => void;
  onRefreshChancellorReport?: () => void;
  onPromoteTalent?: (talentId: string) => void;
  onDemoteTalent?: (talentId: string) => void;
  onTreatTalent?: (talentId: string) => void;
  onSetHeir?: (talentId: string | null) => void;
  onConsultMemorial?: (memorialId: string) => void;
  onResolveMemorial?: (memorialId: string, decision: 'approve' | 'reject') => void;
  onDraftMemorial?: (kind: MemorialKind) => void;
  onRespondRebellion?: (choice: FeudalRebellionChoice) => void;
  onFoundCity?: (templateId: string) => void;
  onUpgradeCity?: (cityId: string, action: 'upgrade_city' | 'build_house' | 'upgrade_house') => void;
  onBuildFortress?: (cityId?: string) => void;
  onUpgradeFortress?: (fortressId: string, action: 'upgrade' | 'reinforce') => void;
  onManageFarming?: (kind: 'farmland' | 'pig_farm' | 'chicken_farm' | 'cattle_ranch', action: 'build' | 'upgrade' | 'tend') => void;
  onTravelToSite?: (x: number, y: number, label: string) => void;
  onRecruitUnit?: (unitType: MilitaryUnitId, count: number) => void;
  onTrainUnits?: () => void;
  onResearchTech?: (techId: TechId) => void;
  onBuildCanal?: (templateId: string) => void;
  onResolveDeptRequest?: (requestId: string, action: 'fulfill' | 'defer') => void;
  onCreateCustomDept?: (
    name: string,
    directorTalentId: string | null,
    staffCount: number,
    dutyKind: CustomDepartmentDuty
  ) => void;
  onManageCustomDept?: (
    deptId: string,
    action: 'adjust_staff' | 'assign_director' | 'dissolve',
    delta?: number,
    directorTalentId?: string | null
  ) => void;
  onDelegateRegency?: (talentId: string) => void;
  onStartPersonalExpedition?: (targetId: string) => void;
  onReturnFromExpedition?: () => void;
  onDispatchGeneralCampaign?: (
    generalTalentId: string,
    targetId: string,
    commandText: string,
    units: Partial<MilitaryUnitCounts>
  ) => void;
  onExpandUrbanCharter?: (action: 'upgrade_charter' | 'invite_settlers') => void;
  onInnerCourtTransfer?: (direction: 'treasury_to_inner' | 'inner_to_treasury', gold: number, food: number) => void;
  onInnerCourtStaff?: (role: 'maids' | 'eunuchs' | 'artisans', delta: number) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  tax: '稅收',
  market: '市場',
  salary: '薪金',
  build: '建設',
  talent: '人才',
  corruption: '貪污',
  military: '軍備',
  treat: '醫療',
  rites: '禮儀',
  rebellion: '民變',
  farming: '農牧',
  transfer: '調撥',
};

export const FeudalHubPanel: React.FC<FeudalHubPanelProps> = ({
  island,
  initialTab = 'court',
  onClose,
  onOpenTalentMarket,
  onOpenWorldMap,
  onMarketTrade,
  onBuildHousing,
  onUpgradeRoad,
  onSetTaxRate,
  onCollectTax,
  onRunDailySettlement,
  onSetLawLevel,
  onUpgradePrison,
  onUpgradeWall,
  onRecruitArmy,
  onSetOutpostDiplomacy,
  onSetCourtPolicy,
  onMenxiaReview,
  onConductPersonnelReview,
  onHoldRitesAction,
  onDrillArmy,
  onConductInterrogation,
  onUpgradeWaterworks,
  onRefreshChancellorReport,
  onPromoteTalent,
  onDemoteTalent,
  onTreatTalent,
  onSetHeir,
  onConsultMemorial,
  onResolveMemorial,
  onDraftMemorial,
  onRespondRebellion,
  onFoundCity,
  onUpgradeCity,
  onBuildFortress,
  onUpgradeFortress,
  onManageFarming,
  onTravelToSite,
  onRecruitUnit,
  onTrainUnits,
  onResearchTech,
  onResolveDeptRequest,
  onCreateCustomDept,
  onManageCustomDept,
  onDelegateRegency,
  onStartPersonalExpedition,
  onReturnFromExpedition,
  onDispatchGeneralCampaign,
  onExpandUrbanCharter,
  onSuppressBandits,
  onPriceOfficeAction,
  onCabinetAssign,
  onCabinetAction,
  onSpyAgencyAction,
  onInvestigateMinister,
  onTalkToMinister,
  onApproveMinisterSuggestion,
  onMinisterAction,
  onResolveAccusation,
  onInnerCourtTransfer,
  onInnerCourtStaff,
}) => {
  const [tab, setTab] = useState<FeudalTab>(initialTab);
  const [activeMinistry, setActiveMinistry] = useState<MinistryId | null>(null);
  const [qtyMult, setQtyMult] = useState<1 | 3>(1);

  useEffect(() => {
    setTab(initialTab);
    if (initialTab !== 'court') setActiveMinistry(null);
  }, [initialTab]);

  const feudal = useMemo(() => ensureFeudalState(island), [island]);
  const gov = feudal.government!;
  const talentMarket = useMemo(() => ensureTalentMarket(island), [island]);
  const talentBonuses = useMemo(() => computeTalentBonuses(talentMarket), [talentMarket]);
  const treasury = island.civilization.treasury;

  const { commonerCap, officialCap } = getHousingCapacity(feudal.housing);
  const totalPop = getTotalCommonerPopulation(feudal);
  const roadBonus = getRoadBonuses(feudal.roads);
  const taxEst = getDailyTaxEstimate(feudal, talentBonuses.revenuePct);
  const salaryEst = getDailySalaryEstimate(talentMarket);
  const todayLedger = getLedgerSummary(feudal, island.day, 1);
  const weekLedger = getLedgerSummary(feudal, island.day, 7);
  const defensePower = computeIslandDefensePower(island);
  const eraStatus = checkEraAdvancement(island);
  const guideSteps = useMemo(() => getFeudalGuideSteps(island), [island]);
  const guideDoneCount = guideSteps.filter((s) => s.done).length;
  const pendingMemorialsCount = (gov.memorials ?? []).filter(
    (m) => m.status === 'pending' || m.status === 'debated'
  ).length;
  const pendingReqCount = (feudal.deptRequests ?? []).filter((r) => r.status === 'pending').length;
  const milSummary = useMemo(() => computeMilitarySummary(feudal, talentBonuses.warPct), [feudal, talentBonuses.warPct]);
  const scaledPop = useMemo(() => getRealPopulationSummary(island, feudal), [island, feudal]);
  const canalBonuses = useMemo(() => getCanalAggregateBonuses(feudal.canals ?? []), [feudal.canals]);

  const costMult = getWorksBuildCostMultiplier(feudal, talentBonuses.worksPct);
  const cTier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, feudal.housing.commonerLevel))];
  const nextCTier =
    feudal.housing.commonerLevel < COMMONER_HOUSING_TIERS.length - 1
      ? COMMONER_HOUSING_TIERS[feudal.housing.commonerLevel + 1]
      : null;
  const oTier = OFFICIAL_HOUSING_TIERS[Math.min(3, Math.max(0, feudal.housing.officialLevel))];
  const nextOTier = feudal.housing.officialLevel < 3 ? OFFICIAL_HOUSING_TIERS[feudal.housing.officialLevel + 1] : null;
  const nextRoad = feudal.roads.level < 3 ? ROAD_TIERS[feudal.roads.level + 1] : null;
  const curWater = WATERWORKS_TIERS[Math.min(3, Math.max(0, gov.waterworksLevel))];
  const nextWater = gov.waterworksLevel < 3 ? WATERWORKS_TIERS[gov.waterworksLevel + 1] : null;

  const recentLedger = [...feudal.ledger].reverse().slice(0, 24);
  const isLowTaxDeficit = feudal.taxRate === 'low' && salaryEst.totalGold > taxEst.goldTax;

  const chancellor = talentBonuses.directorsByDept.chancellor;
  const agriDir = talentBonuses.directorsByDept.agriculture;
  const agriEffectivePct = agriDir ? getDirectorEffectiveBonus(agriDir, 'agriculture') : 0;

  const ministryPct = (m: MinistryId): number => {
    switch (m) {
      case 'personnel': return talentBonuses.personnelPct;
      case 'revenue': return talentBonuses.revenuePct;
      case 'rites': return talentBonuses.ritesPct;
      case 'war': return talentBonuses.warPct;
      case 'justice': return talentBonuses.justicePct;
      case 'works': return talentBonuses.worksPct;
    }
  };

  const ministryEffectSummary = (m: MinistryId): string => {
    const pct = ministryPct(m);
    switch (m) {
      case 'personnel':
        return pct > 0 ? `忠誠回復 +${Math.max(1, Math.round(pct / 20))}/日 · 升遷折減` : '管理官員考核、升貶與繼任';
      case 'revenue':
        return `稅收 ${pct > 0 ? `+${Math.round(pct * 0.45)}%` : '標準'} · 統轄司農司(${agriDir ? `${agriDir.name}+${agriEffectivePct}%` : '待任'})`;
      case 'rites':
        return `文化 ${gov.cultureScore} (學堂Lv.${gov.educationLevel})${pct > 0 ? ` · 民心+${Math.max(2, Math.round(pct / 12))}/日` : ''}`;
      case 'war':
        return `全島防禦 ${defensePower} · 守備軍 ${feudal.order.armyCount} 人${pct > 0 ? ` · 戰力+${pct}%` : ''}`;
      case 'justice':
        return `治安 ${feudal.order.publicOrder}% · 犯罪 ${feudal.order.crimeRate}%${pct > 0 ? ` · 壓制+${pct}%` : ''}`;
      case 'works':
        return `建材折減 ${Math.round((1 - costMult) * 100)}% · 路Lv.${feudal.roads.level} · 水利Lv.${gov.waterworksLevel}`;
    }
  };

  const renderTreasuryView = () => (
    <div className="space-y-3">
      {/* Side-by-side 國庫 (戶部) vs 內帑 (內務府) */}
      <InnerCourtLedgerCard
        island={island}
        onTransfer={onInnerCourtTransfer}
        onAdjustStaff={onInnerCourtStaff}
      />

      {/* Affiliated Bureau: Si-Nong (Agriculture) — Shen Feng placement */}
      <div
        data-testid="revenue-sinong-card"
        className="rounded-xl bg-[#14231A] border border-[#52B788]/45 p-3 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-[#86EFAC] flex items-center gap-1.5 flex-wrap">
            <span>🌾 戶部附屬司局 · 司農司（農業司）</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#163022] border border-[#86EFAC]/40">
              歸屬戶部糧食財政
            </span>
          </div>
          {agriDir ? (
            <div className="text-xs text-[#EFE3C8] flex flex-wrap items-center gap-x-2">
              <span>主管：<strong>{agriDir.name}</strong></span>
              <span className="text-[#FDE047]">{TALENT_RANK_META[agriDir.rank ?? 'clerk'].label} · {'★'.repeat(agriDir.stars)}</span>
              <span className="text-[#86EFAC]">忠誠 {agriDir.loyalty ?? 78}%</span>
              {feudal.heirId === agriDir.id && <span className="text-[#FDE047] font-bold">👑 繼承人</span>}
              <span className="text-[#BAE6FD]">實質農業加成 +{agriEffectivePct}%（自由農民耕作與畜牧日產）</span>
            </div>
          ) : (
            <div className="text-xs text-[#C4B28F]">司農司暫缺主管，可於人才市場招募「農業司專才」歸屬戶部運作。</div>
          )}
        </div>
        {onOpenTalentMarket && !agriDir && (
          <button
            type="button"
            onClick={() => onOpenTalentMarket('bureau')}
            className="px-2.5 py-1 rounded-lg bg-[#2B4C35] text-[#D1FAE5] text-xs font-bold cursor-pointer"
          >
            前往招募農業主管
          </button>
        )}
      </div>

      {/* Tax Rate Selector + Immediate Settlement Button */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FDE047]">⚖️ 稅率調整與每日稅薪結算</h3>
            <p className="text-[11px] text-[#C4B28F] mt-0.5">{TAX_RATE_META[feudal.taxRate].desc}</p>
          </div>
          <button
            type="button"
            data-testid="run-settlement-btn"
            onClick={onRunDailySettlement}
            className="px-3 py-1.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            執行日結（收稅＋發薪）
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['low', 'medium', 'high'] as TaxRateId[]).map((rate) => {
            const active = feudal.taxRate === rate;
            return (
              <button
                key={rate}
                type="button"
                data-testid={`tax-rate-${rate}`}
                onClick={() => onSetTaxRate(rate)}
                className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                  active
                    ? rate === 'high'
                      ? 'bg-[#7F1D1D] border-[#F87171] text-[#FECACA]'
                      : 'bg-[#D99B38] border-[#FDE047] text-[#16110E]'
                    : 'bg-[#120E0D] border-[#D9C7A3]/20 text-[#C4B28F] hover:text-[#EFE3C8]'
                }`}
              >
                {TAX_RATE_META[rate].label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2 pt-0.5">
          {onCollectTax && (
            <button
              type="button"
              data-testid="collect-tax-now-btn"
              disabled={feudal.lastTaxCollection?.day === island.day}
              onClick={onCollectTax}
              className="flex-1 py-2 px-3 rounded-lg bg-[#166534] hover:bg-[#15803D] disabled:opacity-50 disabled:cursor-not-allowed border border-[#86EFAC]/55 text-[#DCFCE7] text-xs font-bold cursor-pointer"
            >
              {feudal.lastTaxCollection?.day === island.day
                ? `✓ 今日已完成徵稅（+${feudal.lastTaxCollection.goldCollected}金 / +${feudal.lastTaxCollection.foodCollected}糧）`
                : `💰 立即收稅（+${taxEst.goldTax}金 / +${taxEst.foodTax}糧）`}
            </button>
          )}
        </div>

        {/* Detailed Tax Breakdown matching National Treasury 1-to-1 */}
        <div
          data-testid="tax-breakdown-card"
          className="rounded-lg bg-[#120E0D] border border-[#D4AF37]/30 p-3 space-y-2 text-[11px] font-mono-num"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-sans font-bold text-[#FDE68A]">📋 自由百姓稅收明細（已廢除奴隸制）</span>
            <span className="text-[#BAE6FD]">
              現行稅率：{TAX_RATE_META[feudal.taxRate].label} · 民心影響{' '}
              <strong className={taxEst.moodDelta > 0 ? 'text-[#86EFAC]' : taxEst.moodDelta < 0 ? 'text-[#FCA5A5]' : 'text-[#FDE68A]'}>
                {taxEst.moodDelta > 0 ? `+${taxEst.moodDelta}` : taxEst.moodDelta}%
              </strong>
            </span>
          </div>
          {Boolean(feudal.emancipatedSlavesCount && feudal.emancipatedSlavesCount > 0) && (
            <div className="font-sans rounded bg-[#163022]/80 border border-[#52B788]/40 px-2 py-1 text-[#BBF7D0]">
              📜 第 {feudal.emancipatedDay ?? island.day} 天廢奴改稅：原 {feudal.emancipatedSlavesCount} 名奴隸已全部轉為自由農民與工匠，總人口無損並已納入納稅名冊。
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded bg-[#1A1512] p-2">
              <div className="font-sans text-[#C4B28F] text-[10px]">納稅戶數（每戶5口）</div>
              <div className="text-[#EFE3C8] font-bold">{taxEst.households.toLocaleString()} 戶</div>
            </div>
            <div className="rounded bg-[#1A1512] p-2">
              <div className="font-sans text-[#C4B28F] text-[10px]">納稅百姓人數</div>
              <div className="text-[#EFE3C8] font-bold">
                {taxEst.taxpayersReal.toLocaleString()} 人
                <span className="block text-[9px] font-normal text-[#A89B86]">（{taxEst.taxpayersRaw} 單位）</span>
              </div>
            </div>
            <div className="rounded bg-[#1A1512] p-2">
              <div className="font-sans text-[#C4B28F] text-[10px]">每戶應繳（金／糧）</div>
              <div className="text-[#FDE68A] font-bold">
                {taxEst.perHouseholdGold.toFixed(3)} 金 / {taxEst.perHouseholdFood.toFixed(3)} 糧
                <span className="block text-[9px] font-normal text-[#A89B86]">
                  每單位 {taxEst.perUnitGold}金 / {taxEst.perUnitFood}糧
                </span>
              </div>
            </div>
            <div className="rounded bg-[#1A1512] p-2">
              <div className="font-sans text-[#C4B28F] text-[10px]">預計總入庫（金／糧）</div>
              <div className="text-[#86EFAC] font-bold">+{taxEst.goldTax} 金 / +{taxEst.foodTax} 糧</div>
            </div>
          </div>
          {feudal.lastTaxCollection && (
            <div className="font-sans rounded bg-[#17211B] border border-[#52B788]/35 px-2.5 py-1.5 text-[10px] text-[#D1FAE5]">
              最近實收（第 {feudal.lastTaxCollection.day} 天・{feudal.lastTaxCollection.rateLabel}）：
              {feudal.lastTaxCollection.households.toLocaleString()} 戶／{feudal.lastTaxCollection.taxpayersReal.toLocaleString()} 人 ·
              實入國庫 <strong>+{feudal.lastTaxCollection.goldCollected} 金 / +{feudal.lastTaxCollection.foodCollected} 糧</strong> ·
              民心 {feudal.lastTaxCollection.avgMoodBefore}%→{feudal.lastTaxCollection.avgMoodAfter}% ·
              對帳國庫當時結餘 {feudal.lastTaxCollection.treasuryGoldAfter.toLocaleString()} 金 / {feudal.lastTaxCollection.treasuryFoodAfter.toLocaleString()} 糧
            </div>
          )}
        </div>

        {isLowTaxDeficit && (
          <div className="rounded-lg bg-[#451A03] border border-[#F59E0B]/50 px-2.5 py-1.5 text-[11px] text-[#FDE68A]">
            ⚠️ 入不敷支警告：低稅率預估日稅 {taxEst.goldTax} 金，低於官員日薪支出 {salaryEst.totalGold} 金！
          </div>
        )}
        {feudal.embezzledTotalGold > 0 && (
          <div className="rounded-lg bg-[#450A0A]/80 border border-[#F87171]/50 px-2.5 py-1.5 text-[11px] text-[#FECACA]">
            ⚠️ 累計貪污損失：{feudal.embezzledTotalGold} 金（欠薪導致官員私扣稅款，可由刑部審訊追回）
          </div>
        )}
      </div>

      {/* Financial Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center font-mono-num">
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">預估日稅收入</div>
          <div className="text-sm font-bold text-[#86EFAC]">+{taxEst.goldTax}金 / +{taxEst.foodTax}糧</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">預估日薪支出</div>
          <div className="text-sm font-bold text-[#FCA5A5]">-{salaryEst.totalGold}金 / -{salaryEst.totalFood}糧</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">今日淨收支</div>
          <div className={`text-sm font-bold ${todayLedger.netGold >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
            {todayLedger.netGold >= 0 ? `+${todayLedger.netGold}` : todayLedger.netGold} 金
          </div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">近 7 日淨收支</div>
          <div className={`text-sm font-bold ${weekLedger.netGold >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
            {weekLedger.netGold >= 0 ? `+${weekLedger.netGold}` : weekLedger.netGold} 金
          </div>
        </div>
      </div>

      {/* Per-official payroll list */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
        <h4 className="text-xs font-bold text-[#F6C445]">官員薪金明細（{salaryEst.rows.length} 人）</h4>
        {salaryEst.rows.length === 0 ? (
          <div className="text-xs text-[#8A7D6B]">目前尚無招募官員，可到「人才市場」延攬部門主管。</div>
        ) : (
          <div className="space-y-1 text-xs font-mono-num">
            {salaryEst.rows.map((r) => (
              <div key={r.id} className="flex items-center justify-between bg-[#120E0D] rounded px-2.5 py-1.5">
                <span className="text-[#EFE3C8]">
                  {r.name} · <span className="text-[#7DD3FC]">{r.rankLabel}</span>
                  {r.isDirector ? '' : ' (待命半薪)'}
                </span>
                <span className="text-[#FDBA74]">
                  {r.gold > 0 ? `${r.gold}金 / ` : ''}{r.food}糧
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ledger History */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
        <h4 className="text-xs font-bold text-[#F6C445]">戶部總帳紀錄（最近 {recentLedger.length} 筆）</h4>
        {recentLedger.length === 0 ? (
          <div className="text-xs text-[#8A7D6B]">暫無收支紀錄。可到「市場」交易或點擊上方「執行日結」。</div>
        ) : (
          <div className="space-y-1 max-h-56 overflow-y-auto custom-scroll pr-1 text-xs">
            {recentLedger.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 bg-[#120E0D] rounded px-2.5 py-1.5 border border-[#D9C7A3]/10"
              >
                <div className="min-w-0">
                  <span className="font-mono-num text-[#A89B86] mr-1.5">D{entry.day}</span>
                  <span className="text-[10px] px-1 py-0.5 rounded bg-[#26201D] text-[#D9C7A3] mr-1.5">
                    {CATEGORY_LABELS[entry.category] ?? entry.category}
                  </span>
                  <span className="text-[#EFE3C8] truncate">{entry.note}</span>
                </div>
                <span
                  className={`font-mono-num font-bold shrink-0 ${
                    entry.type === 'income' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {entry.type === 'income' ? '+' : '-'}
                  {entry.gold > 0 ? `${entry.gold}金` : ''}
                  {entry.food > 0 ? ` ${entry.food}糧` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderHousingAndRoadsView = () => (
    <div className="space-y-3">
      {talentBonuses.worksPct > 0 && (
        <div className="rounded-xl bg-[#16291D] border border-[#52B788]/40 px-3 py-2 text-xs text-[#86EFAC]">
          🏛️ 工部主管加成生效中：工程建材費用已享折減（目前係數 {Math.round(costMult * 100)}%）！
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Commoner Housing */}
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#EFE3C8]">🏠 平民房屋</h3>
            <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[#26201D] text-[#FDE047]">
              {cTier.name} × {feudal.housing.commonerCount} 棟
            </span>
          </div>
          <div className="text-xs text-[#C4B28F] space-y-1">
            <div>
              可住人口上限：<strong className={commonerCap >= totalPop ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>{commonerCap} 人</strong>（現有百姓 {totalPop} 人）
            </div>
            <div>滿意度加成：<strong className="text-[#86EFAC]">{cTier.moodBonus >= 0 ? `+${cTier.moodBonus}` : cTier.moodBonus}</strong>（無屋者會不滿逃亡）</div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-testid="build-commoner-housing-btn"
              onClick={() => onBuildHousing('commoner', 'build')}
              className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] text-xs font-bold cursor-pointer"
            >
              增建 1 棟（木{scaleBuildCost(cTier.costWood, costMult)} 石{scaleBuildCost(cTier.costStone, costMult)} 金{scaleBuildCost(cTier.costGold, costMult)}）
            </button>
            {nextCTier && (
              <button
                type="button"
                data-testid="upgrade-commoner-housing-btn"
                onClick={() => onBuildHousing('commoner', 'upgrade')}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#D99B38] hover:bg-[#E5AA46] text-[#16110E] text-xs font-bold cursor-pointer"
              >
                升至{nextCTier.name}（木{scaleBuildCost(nextCTier.costWood, costMult)} 石{scaleBuildCost(nextCTier.costStone, costMult)} 金{scaleBuildCost(nextCTier.costGold, costMult)}）
              </button>
            )}
          </div>
        </div>

        {/* Official Housing */}
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#EFE3C8]">🏯 官員房屋</h3>
            <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[#26201D] text-[#7DD3FC]">
              {oTier.name} × {feudal.housing.officialCount} 棟
            </span>
          </div>
          <div className="text-xs text-[#C4B28F] space-y-1">
            <div>
              可容納官員：<strong className={officialCap >= talentMarket.hired.length ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>{officialCap} 位</strong>（現任 {talentMarket.hired.length} 位）
            </div>
            <div>忠誠度加成：<strong className="text-[#86EFAC]">+{oTier.loyaltyBonus}/日</strong>（官舍不足會減忠誠）</div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-testid="build-official-housing-btn"
              onClick={() => onBuildHousing('official', 'build')}
              className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#355E72] hover:bg-[#41728A] text-white text-xs font-bold cursor-pointer"
            >
              增建 1 棟（木{scaleBuildCost(oTier.costWood, costMult)} 石{scaleBuildCost(oTier.costStone, costMult)} 金{scaleBuildCost(oTier.costGold, costMult)}）
            </button>
            {nextOTier && (
              <button
                type="button"
                data-testid="upgrade-official-housing-btn"
                onClick={() => onBuildHousing('official', 'upgrade')}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#D99B38] hover:bg-[#E5AA46] text-[#16110E] text-xs font-bold cursor-pointer"
              >
                升至{nextOTier.name}（木{scaleBuildCost(nextOTier.costWood, costMult)} 石{scaleBuildCost(nextOTier.costStone, costMult)} 金{scaleBuildCost(nextOTier.costGold, costMult)}）
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Roads */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-[#FDE047]">🛤️ 領地道路系統（已直接顯示於主地圖）</h3>
          <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[#2A2013] border border-[#F6C445]/40 text-[#FDE047]">
            Lv.{feudal.roads.level} · {roadBonus.label}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center bg-[#120E0D] rounded-lg p-2.5 border border-[#D9C7A3]/15 font-mono-num">
          <div>
            <div className="text-[11px] text-[#C4B28F]">移動速度</div>
            <div className="text-sm font-bold text-[#86EFAC]">+{roadBonus.speedBonusPct}%</div>
          </div>
          <div>
            <div className="text-[11px] text-[#C4B28F]">市場賣價</div>
            <div className="text-sm font-bold text-[#FDE047]">+{roadBonus.tradeBonusPct}%</div>
          </div>
          <div>
            <div className="text-[11px] text-[#C4B28F]">每日稅收</div>
            <div className="text-sm font-bold text-[#7DD3FC]">+{roadBonus.taxBonusPct}%</div>
          </div>
        </div>
        {nextRoad ? (
          <button
            type="button"
            data-testid="upgrade-road-btn"
            onClick={onUpgradeRoad}
            className="w-full py-2 px-3 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer"
          >
            修築升級為「{nextRoad.name}」（木{scaleBuildCost(nextRoad.costWood, costMult)} 石{scaleBuildCost(nextRoad.costStone, costMult)} 金{scaleBuildCost(nextRoad.costGold, costMult)}）
          </button>
        ) : (
          <div className="text-xs text-[#86EFAC] font-semibold text-center py-1">
            ✓ 已修築至最高等級「大道」，全島交通與商貿暢通無阻！
          </div>
        )}
      </div>

      {/* Waterworks (Works Ministry infrastructure) */}
      <div className="rounded-xl bg-[#1A1512] border border-[#38BDF8]/35 p-3.5 space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-[#7DD3FC]">🌊 工部農田水利工程</h3>
          <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[#0F2736] text-[#BAE6FD]">
            Lv.{gov.waterworksLevel} · {curWater.name}
          </span>
        </div>
        <div className="text-xs text-[#C4B28F]">
          每日百姓糧水消耗減免 <strong className="text-[#86EFAC]">{curWater.upkeepReliefPct}%</strong> · 國庫每日產水 <strong className="text-[#7DD3FC]">+{curWater.waterGain}</strong>
        </div>
        {nextWater ? (
          <button
            type="button"
            data-testid="upgrade-waterworks-btn"
            onClick={onUpgradeWaterworks}
            className="w-full py-2 px-3 rounded-lg bg-[#164E63] hover:bg-[#1E6680] text-[#E0F2FE] text-xs font-bold cursor-pointer"
          >
            修築水利「{nextWater.name}」（木{scaleBuildCost(nextWater.costWood, costMult)} 石{scaleBuildCost(nextWater.costStone, costMult)} 金{scaleBuildCost(nextWater.costGold, costMult)}）
          </button>
        ) : (
          <div className="text-xs text-[#86EFAC] font-semibold text-center">✓ 已修築最高級「都江大堰」！</div>
        )}
      </div>

      {/* Canals & Topography Summary Link */}
      <div className="rounded-xl bg-[#142026] border border-[#22D3EE]/35 p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5 text-xs">
          <div className="font-bold text-[#67E8F9]">🚢 地勢運河網（已竣工 {canalBonuses.count} 條）</div>
          <div className="text-[11px] text-[#BAE6FD] font-mono-num">
            運河實益：農耕 +{canalBonuses.farmBonusPct}% · 貿易 +{canalBonuses.tradeBonusPct}% · 航速 +{canalBonuses.speedBonusPct}%
          </div>
        </div>
        {onOpenWorldMap && (
          <button
            type="button"
            onClick={onOpenWorldMap}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            查看地圖山河與開鑿運河
          </button>
        )}
      </div>
    </div>
  );

  const renderOrderAndWarView = (mode: 'all' | 'war' | 'justice') => (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center font-mono-num">
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">公共治安</div>
          <div className="text-sm font-bold text-[#86EFAC]">{feudal.order.publicOrder}%</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">犯罪率</div>
          <div className="text-sm font-bold text-[#FCA5A5]">{feudal.order.crimeRate}%</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">現役守備軍</div>
          <div className="text-sm font-bold text-[#FDE047]">{feudal.order.armyCount} 人</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">全島總防禦</div>
          <div className="text-sm font-bold text-[#7DD3FC]">{defensePower}</div>
        </div>
      </div>

      {(mode === 'all' || mode === 'justice') && (
        <>
          <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#F6C445]">⚖️ 刑部法度等級：{LAW_LEVEL_META[feudal.order.lawLevel].label}</div>
              {onConductInterrogation && (
                <button
                  type="button"
                  data-testid="justice-interrogate-btn"
                  onClick={onConductInterrogation}
                  className="px-2.5 py-1 rounded-lg bg-[#4C1D95] hover:bg-[#5B21B6] text-[#EDE9FE] text-xs font-bold cursor-pointer"
                >
                  🔍 升堂審訊稽查（降犯罪＋追貪贓）
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['lenient', 'standard', 'strict'] as LawLevelId[]).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => onSetLawLevel(lv)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                    feudal.order.lawLevel === lv
                      ? 'bg-[#D99B38] border-[#FDE047] text-[#16110E]'
                      : 'bg-[#120E0D] border-[#D9C7A3]/20 text-[#C4B28F]'
                  }`}
                >
                  {LAW_LEVEL_META[lv].label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#C4B28F]">
              {LAW_LEVEL_META[feudal.order.lawLevel].desc} · 累計審訊 {gov.interrogationsDone} 次 · 已追回贓金 {gov.corruptionRecoveredGold} 金
            </p>
          </div>

          <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
            <div className="text-xs font-bold text-[#EFE3C8]">🏛️ 刑部大牢（監獄） Lv.{feudal.order.prisonLevel}/3</div>
            <div className="text-[11px] text-[#C4B28F]">降低犯罪率並提升治安穩定</div>
            <button
              type="button"
              disabled={feudal.order.prisonLevel >= 3}
              onClick={onUpgradePrison}
              className="w-full py-1.5 rounded-lg bg-[#355E72] hover:bg-[#41728A] disabled:bg-[#26201D] disabled:text-[#7D705F] text-white text-xs font-bold cursor-pointer"
            >
              {feudal.order.prisonLevel >= 3
                ? '已達最高級'
                : `升級 Lv.${feudal.order.prisonLevel + 1} (木${60 * (feudal.order.prisonLevel + 1)} 石${80 * (feudal.order.prisonLevel + 1)} 金${feudal.order.prisonLevel + 1})`}
            </button>
          </div>
        </>
      )}

      {(mode === 'all' || mode === 'war') && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
              <div className="text-xs font-bold text-[#EFE3C8]">🏰 城牆 Lv.{feudal.order.wallLevel}/3</div>
              <div className="text-[11px] text-[#C4B28F]">每級防禦 +28（顯示於主地圖）</div>
              <button
                type="button"
                disabled={feudal.order.wallLevel >= 3}
                onClick={onUpgradeWall}
                className="w-full py-1.5 rounded-lg bg-[#D99B38] hover:bg-[#E5AA46] disabled:bg-[#26201D] disabled:text-[#7D705F] text-[#16110E] text-xs font-bold cursor-pointer"
              >
                {feudal.order.wallLevel >= 3
                  ? '已達最高級'
                  : `升級 Lv.${feudal.order.wallLevel + 1} (石${100 * (feudal.order.wallLevel + 1)} 鐵${60 * (feudal.order.wallLevel + 1)} 金${2 * (feudal.order.wallLevel + 1)})`}
              </button>
            </div>

            <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
              <div className="text-xs font-bold text-[#EFE3C8]">⚔️ 招募守備軍</div>
              <div className="text-[11px] text-[#C4B28F]">每名守備軍防禦 +10 並壓制犯罪</div>
              <button
                type="button"
                onClick={() => onRecruitArmy(1)}
                className="w-full py-1.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer"
              >
                招募 1 名（糧60 鐵30 金1）
              </button>
            </div>

            {onDrillArmy && (
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
                <div className="text-xs font-bold text-[#EFE3C8]">🥁 兵部大閱兵操練</div>
                <div className="text-[11px] text-[#C4B28F]">戰備加成：+{gov.armyDrillBonus} 防禦（隨日衰減）</div>
                <button
                  type="button"
                  data-testid="war-drill-btn"
                  onClick={onDrillArmy}
                  className="w-full py-1.5 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] text-[#FECACA] text-xs font-bold cursor-pointer"
                >
                  操練守備軍（糧40 鐵10）
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
            <h4 className="text-xs font-bold text-[#F6C445]">🕊️ 兵部／外島外交與宣戰（跨島即時聯動為簡化版本）</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {island.outposts.map((op) => {
                const dip = op.diplomacy ?? 'neutral';
                return (
                  <div key={op.id} className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#EFE3C8]">{op.name}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        dip === 'allied' ? 'bg-[#163022] text-[#86EFAC]' : dip === 'war' ? 'bg-[#450A0A] text-[#FECACA]' : 'bg-[#26201D] text-[#C4B28F]'
                      }`}>
                        {dip === 'allied' ? '同盟' : dip === 'war' ? '交戰' : '中立'}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => onSetOutpostDiplomacy(op.id, 'allied')}
                        className="flex-1 py-1 rounded bg-[#2B4C35] text-[#D1FAE5] text-[11px] font-semibold cursor-pointer"
                      >
                        結盟
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetOutpostDiplomacy(op.id, 'neutral')}
                        className="flex-1 py-1 rounded bg-[#26201D] text-[#D9C7A3] text-[11px] cursor-pointer"
                      >
                        停戰
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetOutpostDiplomacy(op.id, 'war')}
                        className="flex-1 py-1 rounded bg-[#7F1D1D] text-[#FECACA] text-[11px] font-semibold cursor-pointer"
                      >
                        宣戰
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderDedicatedMinistry = (mId: MinistryId) => {
    const meta = TALENT_DEPARTMENTS[mId];
    const minister = talentBonuses.directorsByDept[mId];
    const effPct = ministryPct(mId);

    return (
      <div className="space-y-3" data-testid={`ministry-panel-${mId}`}>
        {/* Back header */}
        <div className="rounded-xl bg-[#1B1512] border border-[#D99B38]/40 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="back-to-court-btn"
              onClick={() => setActiveMinistry(null)}
              className="px-2.5 py-1 rounded-lg bg-[#2A2013] hover:bg-[#3A2C1B] border border-[#F6C445]/40 text-[#FDE047] text-xs font-bold cursor-pointer shrink-0"
            >
              ← 返回朝廷總覽
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold flex items-center gap-1.5" style={{ color: meta.color }}>
                <span>{meta.icon} {meta.name}</span>
                {effPct > 0 && (
                  <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-[#163022] text-[#86EFAC]">
                    效能 +{effPct}%
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#C4B28F] truncate">
                {minister
                  ? `尚書主管：${minister.name}（${TALENT_RANK_META[minister.rank ?? 'clerk'].label} · 忠誠 ${minister.loyalty ?? 78}% · 考核 ${minister.reviewScore ?? 70}）`
                  : '目前尚無本部尚書（可前往人才市場招募）'}
              </div>
            </div>
          </div>
          {!minister && onOpenTalentMarket && (
            <button
              type="button"
              onClick={() => onOpenTalentMarket('ministry')}
              className="px-2.5 py-1 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer shrink-0"
            >
              前往人才市場招募
            </button>
          )}
        </div>

        {/* 1. 吏部（人事） */}
        {mId === 'personnel' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#1A1512] border border-[#93C5FD]/35 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#D9C7A3]">
                掌管全島官員任命、考績評定、升遷賞罰與繼承安排。上次考績：第 {gov.lastReviewDay} 天
              </div>
              {onConductPersonnelReview && (
                <button
                  type="button"
                  data-testid="personnel-review-btn"
                  onClick={onConductPersonnelReview}
                  className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1D4ED8] text-[#DBEAFE] text-xs font-bold cursor-pointer"
                >
                  📋 執行吏部考績覆核
                </button>
              )}
            </div>

            {talentMarket.hired.length === 0 ? (
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-6 text-center text-xs text-[#C4B28F]">
                暫無已招募官員檔案，請前往「人才市場」延攬官員。
              </div>
            ) : (
              <div className="space-y-2">
                {talentMarket.hired.map((tal) => {
                  const rank = tal.rank ?? 'clerk';
                  const rankIdx = TALENT_RANK_ORDER.indexOf(rank);
                  const isHeir = feudal.heirId === tal.id;
                  const activeDept = (Object.entries(talentMarket.directors).find(([, id]) => id === tal.id)?.[0] ?? null);
                  const activeMeta = activeDept ? TALENT_DEPARTMENTS[activeDept as keyof typeof TALENT_DEPARTMENTS] : null;
                  return (
                    <div key={tal.id} className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5 text-xs">
                        <div className="font-bold text-[#EFE3C8] flex items-center gap-1.5 flex-wrap">
                          <span>{tal.avatar} {tal.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#27201B] text-[#FDE047]">{TALENT_RANK_META[rank].label}</span>
                          {isHeir && <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#422006] text-[#FDE047]">👑 繼承人</span>}
                          {activeMeta && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#163022] text-[#86EFAC]">
                              {activeMeta.name}{activeMeta.parentLabel ? ` (${activeMeta.parentLabel})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#C4B28F] font-mono-num">
                          年齡 {tal.age ?? 30} · 健康 {tal.health ?? 90}% · 忠誠 {tal.loyalty ?? 78}% · 考核 {tal.reviewScore ?? 72}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {onPromoteTalent && rankIdx < TALENT_RANK_ORDER.length - 1 && (
                          <button type="button" onClick={() => onPromoteTalent(tal.id)} className="px-2 py-1 rounded bg-[#422006] text-[#FDE047] text-xs font-semibold cursor-pointer">升職</button>
                        )}
                        {onDemoteTalent && rankIdx > 0 && (
                          <button type="button" onClick={() => onDemoteTalent(tal.id)} className="px-2 py-1 rounded bg-[#26201D] text-[#D9C7A3] text-xs cursor-pointer">降職</button>
                        )}
                        {onTreatTalent && (tal.sick || (tal.health ?? 90) < 90) && (
                          <button type="button" onClick={() => onTreatTalent(tal.id)} className="px-2 py-1 rounded bg-[#164E63] text-[#E0F2FE] text-xs font-semibold cursor-pointer">醫治</button>
                        )}
                        {onSetHeir && (
                          <button type="button" onClick={() => onSetHeir(isHeir ? null : tal.id)} className="px-2 py-1 rounded bg-[#27201B] border border-[#D99B38]/40 text-[#FDE047] text-xs cursor-pointer">
                            {isHeir ? '取消繼承' : '指定繼承'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. 戶部（財政＋司農司） */}
        {mId === 'revenue' && renderTreasuryView()}

        {/* 3. 禮部（禮儀教化） */}
        {mId === 'rites' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center font-mono-num">
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
                <div className="text-[11px] text-[#C4B28F]">文化繁榮度</div>
                <div className="text-sm font-bold text-[#F9A8D4]">{gov.cultureScore}</div>
              </div>
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
                <div className="text-[11px] text-[#C4B28F]">學堂教化等級</div>
                <div className="text-sm font-bold text-[#FDE047]">Lv.{gov.educationLevel}</div>
              </div>
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-2.5">
                <div className="text-[11px] text-[#C4B28F]">最近節慶/典禮</div>
                <div className="text-sm font-bold text-[#86EFAC]">D{Math.max(gov.festivalDay, gov.ceremonyDay) || '-'}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
                <div className="text-xs font-bold text-[#F9A8D4]">🕯️ 宗廟祭祀典禮</div>
                <div className="text-[11px] text-[#C4B28F]">安撫先祖與民意：百姓心情 +6%、理智 +15、文化 +12</div>
                <button
                  type="button"
                  data-testid="rites-ceremony-btn"
                  onClick={() => onHoldRitesAction?.('ceremony')}
                  className="w-full py-1.5 rounded-lg bg-[#6B21A8] hover:bg-[#7E22CE] text-white text-xs font-bold cursor-pointer"
                >
                  舉行祭祀（糧{talentBonuses.ritesPct > 0 ? 45 : 60}）
                </button>
              </div>
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
                <div className="text-xs font-bold text-[#7DD3FC]">📖 興辦禮樂書院</div>
                <div className="text-[11px] text-[#C4B28F]">提升教育水平：知識點 +5、文明時代 +15、文化 +18</div>
                <button
                  type="button"
                  data-testid="rites-education-btn"
                  onClick={() => onHoldRitesAction?.('education')}
                  className="w-full py-1.5 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                >
                  興學教化（木{talentBonuses.ritesPct > 0 ? 30 : 40} 糧{talentBonuses.ritesPct > 0 ? 30 : 40}）
                </button>
              </div>
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2">
                <div className="text-xs font-bold text-[#FDE047]">🎆 島嶼大慶典</div>
                <div className="text-[11px] text-[#C4B28F]">全島同慶與婚嫁祝福：百姓心情 +10%、全員飽食與理智回復</div>
                <button
                  type="button"
                  data-testid="rites-festival-btn"
                  onClick={() => onHoldRitesAction?.('festival')}
                  className="w-full py-1.5 rounded-lg bg-[#B45309] hover:bg-[#D97706] text-white text-xs font-bold cursor-pointer"
                >
                  舉辦節慶（糧{talentBonuses.ritesPct > 0 ? 75 : 100} 金1）
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 4. 兵部（軍事） */}
        {mId === 'war' && (
          <div className="space-y-3">
            <MilitaryAndGeneralsView
              island={island}
              feudal={feudal}
              onRecruitUnit={onRecruitUnit}
              onTrainUnits={onTrainUnits}
              onDelegateRegency={onDelegateRegency}
              onStartPersonalExpedition={onStartPersonalExpedition}
              onReturnFromExpedition={onReturnFromExpedition}
              onDispatchGeneralCampaign={onDispatchGeneralCampaign}
            />
            {renderOrderAndWarView('war')}
          </div>
        )}

        {/* 5. 刑部（司法） */}
        {mId === 'justice' && renderOrderAndWarView('justice')}

        {/* 6. 工部（工程） */}
        {mId === 'works' && renderHousingAndRoadsView()}
      </div>
    );
  };

  return (
    <div
      data-testid="feudal-hub-backdrop"
      className="fixed inset-0 z-30 flex items-end md:items-center justify-center bg-[#0C0A09]/55 md:p-4 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="朝廷六部與封建政務中心"
        data-testid="feudal-hub-panel"
        className="hud-surface-warm w-full md:max-w-4xl max-h-[84vh] md:max-h-[88vh] rounded-t-2xl md:rounded-2xl border border-[#D99B38]/45 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="px-4 py-3 border-b border-[#D9C7A3]/20 flex items-center justify-between gap-2 shrink-0 bg-[#1B1512]">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-bold text-[#FDE047] flex items-center gap-2 truncate">
              <span>🏯 朝廷六部 · 封建政務</span>
              <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-[#2A2013] border border-[#F6C445]/35 text-[#F6C445]">
                第 {island.day} 天
              </span>
            </h2>
            <p className="text-[11px] text-[#C4B28F] truncate mt-0.5">
              國庫總量 金 {treasury.gold.toLocaleString()} / 糧 {treasury.food.toLocaleString()} / 木 {treasury.wood.toLocaleString()} / 石 {treasury.stone.toLocaleString()} ｜ 內帑 金 {ensureInnerCourtState(island, feudal).gold} / 糧 {ensureInnerCourtState(island, feudal).food}
            </p>
          </div>
          <button
            type="button"
            data-testid="feudal-hub-close-btn"
            onClick={onClose}
            aria-label="關閉封建政務"
            className="px-3 py-1.5 rounded-xl bg-[#3A221D] hover:bg-[#4F2D27] border border-[#FCA5A5]/45 text-[#FECACA] text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
          >
            關閉
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-3 py-2 border-b border-[#D9C7A3]/15 bg-[#15110F] flex items-center gap-1.5 overflow-x-auto custom-scroll shrink-0">
          {(
            [
              ['court', '🏛️ 朝廷 / 六部'],
              ['cabinet', '⚖️ 內閣 / 平準'],
              ['spy', '👁️ 百官 / 東廠'],
              ['depts', `📋 部門需求/創部 (${pendingReqCount})`],
              ['military', `⚔️ 兵種/遣將 (${milSummary.totalUnits}營)`],
              ['tech', '🔬 格物科技'],
              ['memorials', `📜 奏摺 (${pendingMemorialsCount})`],
              ['empire', `🏙️ 城池要塞 (${(feudal.cities ?? []).length})`],
              ['farming', '🌾 農牧莊園'],
              ['market', '市場'],
              ['housing', '房屋 / 路'],
              ['treasury', '戶部總帳'],
              ['population', `人口 (${scaledPop.realTotalPopulation.toLocaleString()})`],
              ['order', '秩序 / 外交'],
              ['guide', `指南 / 權限 (${guideDoneCount}/6)`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`feudal-tab-${id}`}
              onClick={() => {
                setTab(id);
                if (id !== 'court') setActiveMinistry(null);
              }}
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

        {/* Warning banner if any */}
        {(feudal.lastWarning || feudal.riotActive || feudal.activeRebellion || !chancellor || talentBonuses.chancellorLowLoyalty) && (
          <div className="px-4 py-1.5 border-b border-[#F87171]/35 bg-[#450A0A]/80 text-[11px] font-semibold text-[#FECACA] shrink-0">
            ⚠️ {feudal.activeRebellion || feudal.riotActive ? '民變造反中（防禦 -25%）！' : ''}
            {!chancellor
              ? '宰相空缺中：六部統籌效率 -15%，請至人才市場招募宰相。'
              : talentBonuses.chancellorLowLoyalty
                ? `宰相「${chancellor.name}」忠誠過低，六部效能下降！`
                : ''}
            {feudal.lastWarning ? ` ${feudal.lastWarning}` : ''}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scroll p-3 md:p-4 space-y-3">
          <RebellionCrisisBanner feudal={feudal} onRespondRebellion={onRespondRebellion} />

          {/* 0. COURT OVERVIEW / SIX MINISTRIES / THREE PROVINCES */}
          {tab === 'court' && (
            activeMinistry ? (
              renderDedicatedMinistry(activeMinistry)
            ) : (
              <div className="space-y-3" data-testid="court-overview-view">
                {/* System H: Always display who holds Memorial Approval Authority */}
                <RegencyAuthorityBar
                  island={island}
                  feudal={feudal}
                  onDelegateRegency={onDelegateRegency}
                  onReturnFromExpedition={onReturnFromExpedition}
                  compact={false}
                />
                {/* Chancellor / Prime Minister Banner */}
                <div
                  data-testid="chancellor-card"
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    chancellor && !talentBonuses.chancellorLowLoyalty
                      ? 'bg-[#1D1B11] border-[#FDE047]/45'
                      : 'bg-[#271514] border-[#FCA5A5]/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-bold text-[#FDE047] flex items-center gap-2 flex-wrap">
                        <span>👑 宰相 / 首輔（百官之首）</span>
                        {chancellor ? (
                          <span className="text-xs px-2 py-0.5 rounded bg-[#163022] text-[#86EFAC] font-mono-num">
                            {chancellor.name} · {'★'.repeat(chancellor.stars)} · 忠誠 {chancellor.loyalty ?? 78}% · 六部加成 {Math.round(talentBonuses.chancellorCoordMult * 100)}%
                          </span>
                        ) : (
                          <span className="text-xs px-2 py-0.5 rounded bg-[#450A0A] text-[#FECACA]">
                            空缺（六部效率 -15%）
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#C4B28F]">
                        {chancellor
                          ? `職級 ${TALENT_RANK_META[chancellor.rank ?? 'clerk'].label} · 考核 ${chancellor.reviewScore ?? 80} · 統籌三省六部與定期奏報`
                          : '目前尚無宰相總領尚書省，建議前往人才市場招募「宰相大才」。'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onRefreshChancellorReport && (
                        <button
                          type="button"
                          data-testid="chancellor-report-btn"
                          onClick={onRefreshChancellorReport}
                          className="px-2.5 py-1 rounded-lg bg-[#2A2013] hover:bg-[#3B2D1B] border border-[#F6C445]/40 text-[#FDE047] text-xs font-bold cursor-pointer"
                        >
                          匯報朝政
                        </button>
                      )}
                      {!chancellor && onOpenTalentMarket && (
                        <button
                          type="button"
                          data-testid="recruit-chancellor-btn"
                          onClick={() => onOpenTalentMarket('chancellor')}
                          className="px-2.5 py-1 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer"
                        >
                          招募宰相
                        </button>
                      )}
                    </div>
                  </div>
                  {(gov.chancellorReports?.length ?? 0) > 0 && (
                    <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 px-2.5 py-1.5 text-[11px] text-[#E7E5E4]">
                      📜 最新匯報：{gov.chancellorReports[0]}
                    </div>
                  )}
                </div>

                {/* Three Provinces Flow */}
                <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#F6C445]">🏛️ 三省執政體系（中書擬策 → 門下審核 → 尚書執行）</h3>
                    <span className="text-[11px] font-mono-num text-[#7DD3FC]">
                      尚書省執行率：{gov.provinces.shangshuExecPct}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1.5">
                      <div className="font-bold text-[#93C5FD]">1. 中書省（草擬國策）</div>
                      <select
                        aria-label="選擇中書省國策"
                        data-testid="zhongshu-policy-select"
                        value={gov.provinces.zhongshuDraft}
                        onChange={(e) => onSetCourtPolicy?.(e.target.value as CourtPolicyId)}
                        className="w-full bg-[#1C1613] border border-[#D9C7A3]/25 rounded px-2 py-1 text-xs text-[#EFE3C8]"
                      >
                        {COURT_POLICY_ORDER.map((pid) => (
                          <option key={pid} value={pid}>
                            {COURT_POLICIES[pid].name}
                          </option>
                        ))}
                      </select>
                      <div className="text-[11px] text-[#C4B28F]">
                        {COURT_POLICIES[gov.provinces.zhongshuDraft].effectSummary}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#FDE047]">2. 門下省（審核封駁）</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                          gov.provinces.menxiaStatus === 'approved' ? 'bg-[#163022] text-[#86EFAC]' : 'bg-[#451A03] text-[#FDE68A]'
                        }`}>
                          {gov.provinces.menxiaStatus === 'approved' ? '準奏頒行' : '建議修訂'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#C4B28F] leading-snug">{gov.provinces.menxiaNote}</div>
                      {onMenxiaReview && (
                        <button
                          type="button"
                          onClick={() => onMenxiaReview(gov.provinces.menxiaStatus !== 'approved')}
                          className="w-full py-1 rounded bg-[#2A2013] hover:bg-[#3A2C1B] text-[#FDE047] text-[11px] font-bold cursor-pointer"
                        >
                          {gov.provinces.menxiaStatus === 'approved' ? '重新覆審時局' : '核准頒行尚書省'}
                        </button>
                      )}
                    </div>

                    <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1">
                      <div className="font-bold text-[#86EFAC]">3. 尚書省（統六部執行）</div>
                      <div className="text-[11px] text-[#C4B28F]">
                        六部在任：<strong className="text-[#FDE047]">{talentBonuses.ministryActiveCount}/6 部</strong>
                      </div>
                      <div className="text-[11px] text-[#C4B28F]">
                        統籌倍率：<strong className="text-[#86EFAC]">{Math.round(talentBonuses.chancellorCoordMult * 100)}%</strong>（含宰相效應）
                      </div>
                    </div>
                  </div>
                </div>

                {/* Six Ministries Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {MINISTRY_ORDER.map((mId) => {
                    const meta = TALENT_DEPARTMENTS[mId];
                    const minister = talentBonuses.directorsByDept[mId];
                    const effPct = ministryPct(mId);

                    return (
                      <div
                        key={mId}
                        data-testid={`ministry-card-${mId}`}
                        className={`rounded-xl border p-3 flex flex-col gap-2 ${
                          minister ? 'bg-[#17211B] border-[#52B788]/45' : 'bg-[#1A1512] border-[#D9C7A3]/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold flex items-center gap-1.5" style={{ color: meta.color }}>
                              <span>{meta.icon} {meta.name}</span>
                            </div>
                            <div className="text-[11px] text-[#C4B28F] mt-0.5">
                              {minister ? (
                                <span className="text-[#EFE3C8]">
                                  主管：<strong>{minister.name}</strong> ({'★'.repeat(minister.stars)} · {TALENT_RANK_META[minister.rank ?? 'clerk'].label} · 忠誠 {minister.loyalty ?? 78}%)
                                </span>
                              ) : (
                                <span className="text-[#FCA5A5]">職位空缺（尚書待補）</span>
                              )}
                            </div>
                          </div>
                          <span className={`text-[11px] font-mono-num font-bold px-2 py-0.5 rounded shrink-0 ${
                            minister ? 'bg-[#163022] text-[#86EFAC]' : 'bg-[#26201D] text-[#A89B86]'
                          }`}>
                            {minister ? `+${effPct}%` : '空缺'}
                          </span>
                        </div>

                        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/10 px-2.5 py-1.5 text-[11px] space-y-0.5">
                          <div className="text-[#BAE6FD]">效果：{ministryEffectSummary(mId)}</div>
                          <div className="text-[#A89B86] truncate">
                            近況：{gov.ministryLogs[mId] ?? meta.autoEffectLabel}
                          </div>
                        </div>

                        {mId === 'revenue' && (
                          <div className="rounded-lg bg-[#14231A] border border-[#52B788]/35 px-2.5 py-1 text-[11px] text-[#86EFAC]">
                            🌾 附屬司農司：{agriDir ? `${agriDir.name}（${TALENT_RANK_META[agriDir.rank ?? 'clerk'].label} · 忠誠${agriDir.loyalty ?? 100}%${feudal.heirId === agriDir.id ? ' · 繼承人' : ''} · 農業+${agriEffectivePct}%）` : '待任命農業主管'}
                          </div>
                        )}

                        <div className="flex items-center gap-2 mt-auto pt-1">
                          <button
                            type="button"
                            data-testid={`enter-ministry-${mId}`}
                            onClick={() => setActiveMinistry(mId)}
                            className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] text-xs font-bold cursor-pointer"
                          >
                            進入本部面板
                          </button>
                          {!minister && onOpenTalentMarket && (
                            <button
                              type="button"
                              data-testid={`recruit-ministry-${mId}`}
                              onClick={() => onOpenTalentMarket('ministry')}
                              className="py-1.5 px-2.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              前往人才市場招募
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {/* 1. DYNAMIC MARKET */}
          {tab === 'market' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[#D9C7A3]">
                  價格隨<strong className="text-[#FDE047]">國庫存量與買賣供求</strong>即時浮動（賣出會跌價、買入會升價）。
                  <br />
                  道路貿易加成：<strong className="text-[#86EFAC]">+{roadBonus.tradeBonusPct}%</strong>
                  {talentBonuses.tradePct > 0 && (
                    <> · 市舶主管：<strong className="text-[#86EFAC]">+{talentBonuses.tradePct}%</strong></>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQtyMult(1)}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                      qtyMult === 1 ? 'bg-[#D99B38] text-[#16110E]' : 'bg-[#26201D] text-[#C4B28F]'
                    }`}
                  >
                    1 倍量
                  </button>
                  <button
                    type="button"
                    onClick={() => setQtyMult(3)}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                      qtyMult === 3 ? 'bg-[#D99B38] text-[#16110E]' : 'bg-[#26201D] text-[#C4B28F]'
                    }`}
                  >
                    3 倍量
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {MARKET_ITEM_ORDER.map((key) => {
                  const meta = MARKET_ITEM_META[key];
                  const state = feudal.market[key];
                  const qty = meta.batchSize * qtyMult;
                  const sellQuote = getMarketBatchQuote(feudal, key, 'sell', qty, talentBonuses.tradePct);
                  const buyQuote = getMarketBatchQuote(feudal, key, 'buy', qty, talentBonuses.tradePct);
                  const stock = treasury[key] ?? 0;
                  const diff = state.price - state.prevPrice;
                  const arrow = diff > 0.0001 ? '↑' : diff < -0.0001 ? '↓' : '→';
                  const trendColor = diff > 0.0001 ? 'text-[#FCA5A5]' : diff < -0.0001 ? 'text-[#86EFAC]' : 'text-[#C4B28F]';
                  const canSell = stock >= qty;
                  const canBuy = treasury.gold >= buyQuote.totalGold;

                  return (
                    <div
                      key={key}
                      data-testid={`market-card-${key}`}
                      className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{meta.icon}</span>
                          <div>
                            <div className="text-sm font-bold text-[#EFE3C8]">{meta.label}</div>
                            <div className="text-[11px] text-[#C4B28F] font-mono-num">國庫存量：{stock}</div>
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-sm font-bold text-[#FDE047]">{state.price.toFixed(3)} 金/單位</div>
                          <div className={`text-[11px] font-semibold ${trendColor}`}>
                            {arrow} {sellQuote.trendPct > 0 ? `+${sellQuote.trendPct}%` : `${sellQuote.trendPct}%`}（基準 {state.basePrice}）
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#D9C7A3]/10">
                        <button
                          type="button"
                          data-testid={`market-sell-${key}`}
                          disabled={!canSell}
                          onClick={() => onMarketTrade(key, 'sell', qty)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${
                            canSell
                              ? 'bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5]'
                              : 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
                          }`}
                        >
                          賣出 {qty} (+{sellQuote.totalGold}金)
                        </button>
                        <button
                          type="button"
                          data-testid={`market-buy-${key}`}
                          disabled={!canBuy}
                          onClick={() => onMarketTrade(key, 'buy', qty)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${
                            canBuy
                              ? 'bg-[#355E72] hover:bg-[#41728A] text-white'
                              : 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
                          }`}
                        >
                          買入 {qty} (-{buyQuote.totalGold}金)
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 0a. DEPARTMENT REQUESTS & CUSTOM DEPARTMENTS */}
          {tab === 'depts' && (
            <CustomDeptsAndRequestsView
              island={island}
              feudal={feudal}
              onResolveDeptRequest={onResolveDeptRequest}
              onCreateCustomDept={onCreateCustomDept}
              onManageCustomDept={onManageCustomDept}
            />
          )}

          {/* 0a-2. DISTINCT MILITARY UNITS, REGENCY & AUTONOMOUS GENERALS */}
          {tab === 'military' && (
            <MilitaryAndGeneralsView
              island={island}
              feudal={feudal}
              onRecruitUnit={onRecruitUnit}
              onTrainUnits={onTrainUnits}
              onDelegateRegency={onDelegateRegency}
              onStartPersonalExpedition={onStartPersonalExpedition}
              onReturnFromExpedition={onReturnFromExpedition}
              onDispatchGeneralCampaign={onDispatchGeneralCampaign}
            />
          )}

          {/* 0a-3. PRODUCTIVITY TECH TREE */}
          {tab === 'tech' && (
            <TechTreeView
              island={island}
              feudal={feudal}
              onResearchTech={onResearchTech}
            />
          )}

          {/* 0b. MEMORIAL INBOX & CROSS-MINISTRY DEBATE */}
          {tab === 'memorials' && (
            <div className="space-y-3">
              <RegencyAuthorityBar
                island={island}
                feudal={feudal}
                onDelegateRegency={onDelegateRegency}
                onReturnFromExpedition={onReturnFromExpedition}
                compact
              />
              <MemorialInboxView
                island={island}
                feudal={feudal}
                onConsultMemorial={onConsultMemorial}
                onResolveMemorial={onResolveMemorial}
                onDraftMemorial={onDraftMemorial}
                onReturnFromExpedition={onReturnFromExpedition}
              />
            </div>
          )}

          {/* 0c. FRONTIER CITIES & MILITARY FORTRESSES */}
          {tab === 'empire' && (
            <CitiesAndFortressesView
              island={island}
              feudal={feudal}
              worksPct={talentBonuses.worksPct}
              onFoundCity={onFoundCity}
              onUpgradeCity={onUpgradeCity}
              onBuildFortress={onBuildFortress}
              onUpgradeFortress={onUpgradeFortress}
              onTravelToSite={onTravelToSite}
              onOpenWorldMap={onOpenWorldMap}
            />
          )}

          {/* 0d. FARMING & LIVESTOCK ESTATE */}
          {tab === 'farming' && (
            <FarmingAndLivestockView
              island={island}
              feudal={feudal}
              worksPct={talentBonuses.worksPct}
              onManageFarming={onManageFarming}
            />
          )}

          {/* 2. HOUSING, ROADS & WATERWORKS */}
          {tab === 'housing' && renderHousingAndRoadsView()}

          {/* 3. CENTRAL TREASURY (戶部總帳) */}
          {tab === 'treasury' && renderTreasuryView()}

          {/* 4. LIVING POPULATION */}
          {tab === 'population' && (
            <div className="space-y-3">
              <ScaledPopulationSection
                island={island}
                feudal={feudal}
                onExpandUrbanCharter={onExpandUrbanCharter}
              />
              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 text-xs text-[#D9C7A3] space-y-1">
                <div>
                  基礎代表人口單位：<strong className="text-[#FDE047]">{totalPop}</strong>（真實百姓 {scaledPop.realCommoners.toLocaleString()} 人） · 王島基本屋量：<strong className={commonerCap >= totalPop ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>{commonerCap}</strong> 單位 · 已廢奴改稅{feudal.emancipatedSlavesCount ? `（解放原奴隸 ${feudal.emancipatedSlavesCount} 名）` : ''}
                </div>
                {(feudal.highTaxDays ?? 0) > 0 && (
                  <div className="text-[#FCA5A5] font-semibold">
                    ⚠️ 已連續 {feudal.highTaxDays} 天維持 25% 重稅：每日民心持續加速下跌，連達 3 天將引爆民變造反！
                  </div>
                )}
              </div>

              {feudal.lastPopulationReport && (
                <div
                  data-testid="population-consequence-report"
                  className="rounded-xl bg-[#171B22] border border-[#7DD3FC]/35 p-3 space-y-1.5 text-xs"
                >
                  <div className="font-bold text-[#7DD3FC]">📊 第 {feudal.lastPopulationReport.day} 天民生與糧食真實結算</div>
                  <div className="text-[#EFE3C8] font-mono-num">{feudal.lastPopulationReport.summary}</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono-num text-[#C4B28F]">
                    <span>稅務影響 {feudal.lastPopulationReport.taxMoodDelta >= 0 ? `+${feudal.lastPopulationReport.taxMoodDelta}` : feudal.lastPopulationReport.taxMoodDelta}</span>
                    <span>糧食影響 {feudal.lastPopulationReport.foodMoodDelta}</span>
                    <span>房舍影響 {feudal.lastPopulationReport.housingMoodDelta >= 0 ? `+${feudal.lastPopulationReport.housingMoodDelta}` : feudal.lastPopulationReport.housingMoodDelta}</span>
                    <span>禮部/畜牧 +{feudal.lastPopulationReport.ritesMoodDelta}</span>
                    {feudal.lastPopulationReport.starvedCount > 0 && (
                      <span className="text-[#FCA5A5] font-bold">💀 糧荒實損 {feudal.lastPopulationReport.starvedCount} 人</span>
                    )}
                    {feudal.lastPopulationReport.sickCount > 0 && (
                      <span className="text-[#FDE68A]">🤒 飢病 {feudal.lastPopulationReport.sickCount} 人</span>
                    )}
                    {feudal.lastPopulationReport.fledCount > 0 && (
                      <span className="text-[#FCA5A5]">🏃 逃亡 {feudal.lastPopulationReport.fledCount} 人</span>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {feudal.population.map((g) => {
                  const statusLabel = (st: 'ample' | 'tight' | 'short' | 'crowded' | 'homeless') =>
                    st === 'ample' ? '充足' : st === 'tight' ? '偏緊' : st === 'crowded' ? '擁擠' : st === 'homeless' ? '無屋!' : '短缺!';
                  const statusColor = (st: 'ample' | 'tight' | 'short' | 'crowded' | 'homeless') =>
                    st === 'ample' ? 'text-[#86EFAC]' : st === 'tight' || st === 'crowded' ? 'text-[#FDE047]' : 'text-[#FCA5A5]';

                  return (
                    <div key={g.id} className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-[#EFE3C8]">{g.name}</span>
                        <span className="font-mono-num text-sm font-bold text-[#FDE047]">{g.count} 人</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-xs font-mono-num bg-[#120E0D] rounded-lg p-2">
                        <span>心情：<strong className={g.mood >= 55 ? 'text-[#86EFAC]' : g.mood >= 35 ? 'text-[#FDE047]' : 'text-[#FCA5A5]'}>{g.mood}%</strong></span>
                        <span>健康：<strong className={g.health >= 65 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>{g.health}%</strong></span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-1 text-[11px]">
                        <span>糧食：<strong className={statusColor(g.foodStatus)}>{statusLabel(g.foodStatus)}</strong></span>
                        <span>飲水：<strong className={statusColor(g.waterStatus)}>{statusLabel(g.waterStatus)}</strong></span>
                        <span>住所：<strong className={statusColor(g.housingStatus)}>{statusLabel(g.housingStatus)}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {(feudal.consequenceHistory?.length ?? 0) > 0 && (
                <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/15 p-3 space-y-1 text-[11px] text-[#D9C7A3]">
                  <div className="font-bold text-[#FDE047]">📜 民生真實變動記錄</div>
                  {(feudal.consequenceHistory ?? []).slice(0, 6).map((line, idx) => (
                    <div key={idx} className="font-mono-num text-[#C4B28F]">• {line}</div>
                  ))}
                </div>
              )}

              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/15 p-3 text-xs text-[#C4B28F] leading-relaxed">
                說明：國庫糧食見底時將直接造成人口餓死、飢病與減員；連續重稅 (25%) 會令民心持續加速跌落；平均民心低於 32%、治安低於 25% 或連續 3 天重稅會引發真實造反事件（搶糧並令全島防禦 -25%）。
              </div>
            </div>
          )}

          {/* 5. ORDER, MILITARY & DIPLOMACY */}
          {tab === 'order' && renderOrderAndWarView('all')}

          {/* 6. GUIDE, MULTIPLAYER PERMISSIONS & NEXT ERA */}
          {tab === 'guide' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#FDE047]">📜 封建新手 6 步目標</h3>
                  <span className="text-xs font-mono-num text-[#86EFAC]">{guideDoneCount}/6 完成</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {guideSteps.map((step, i) => (
                    <div
                      key={step.id}
                      className={`rounded-lg p-2.5 border text-xs ${
                        step.done
                          ? 'bg-[#16291D] border-[#52B788]/45 text-[#D1FAE5]'
                          : 'bg-[#120E0D] border-[#D9C7A3]/15 text-[#D9C7A3]'
                      }`}
                    >
                      <div className="font-bold">
                        {step.done ? '✓' : `${i + 1}.`} {step.title}
                      </div>
                      <div className="text-[11px] opacity-85 mt-0.5">{step.detail}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-1.5 text-xs">
                <div className="font-bold text-[#7DD3FC]">
                  🚀 下一時代目標：{eraStatus.nextEraName ?? '已達最高時代'}（目前：{ERA_DEFINITIONS[island.civilization.era].name}）
                </div>
                {eraStatus.checks.map((chk) => (
                  <div key={chk.label} className={chk.met ? 'text-[#86EFAC]' : 'text-[#C4B28F]'}>
                    {chk.met ? '✓' : '○'} {chk.label}
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2 text-xs">
                <h4 className="font-bold text-[#F6C445]">👥 多人權限分工表</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#D9C7A3]/20 text-[#C4B28F]">
                        <th className="py-1.5 pr-2">權限項目</th>
                        <th className="py-1.5 px-2 text-[#FDE047]">島主 (Lord)</th>
                        <th className="py-1.5 pl-2 text-[#7DD3FC]">第二位玩家 (官員/百姓)</th>
                      </tr>
                    </thead>
                    <tbody className="text-[#EFE3C8] divide-y divide-[#D9C7A3]/10">
                      <tr><td className="py-1.5 pr-2">任命宰相與六部尚書</td><td className="py-1.5 px-2 text-[#86EFAC]">可</td><td className="py-1.5 pl-2">受封官員可協助調度政務</td></tr>
                      <tr><td className="py-1.5 pr-2">市場買賣、建屋修路與水利</td><td className="py-1.5 px-2 text-[#86EFAC]">可</td><td className="py-1.5 pl-2 text-[#86EFAC]">可共同經營領地</td></tr>
                      <tr><td className="py-1.5 pr-2">調整國策、稅率與法度</td><td className="py-1.5 px-2 text-[#86EFAC]">可</td><td className="py-1.5 pl-2">可檢視朝廷奏報與戶部帳目</td></tr>
                      <tr><td className="py-1.5 pr-2">野外採集、結婚與航海作戰</td><td className="py-1.5 px-2 text-[#86EFAC]">可</td><td className="py-1.5 pl-2 text-[#86EFAC]">可（享同行經驗加成）</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
          {tab === 'cabinet' && (
            <CabinetAndPriceView
              island={island}
              onSuppressBandits={onSuppressBandits}
              onPriceOfficeAction={onPriceOfficeAction}
              onCabinetAssign={onCabinetAssign}
              onCabinetAction={onCabinetAction}
              onMarketTrade={onMarketTrade}
            />
          )}
          {tab === 'spy' && (
            <MinistersAndSpyView
              island={island}
              onSpyAgencyAction={onSpyAgencyAction}
              onInvestigateMinister={onInvestigateMinister}
              onTalkToMinister={onTalkToMinister}
              onApproveMinisterSuggestion={onApproveMinisterSuggestion}
              onMinisterAction={onMinisterAction}
              onResolveAccusation={onResolveAccusation}
            />
          )}
        </div>
      </div>
    </div>
  );
};

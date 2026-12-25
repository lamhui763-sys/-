import React, { useMemo, useState } from 'react';
import { getWorksBuildCostMultiplier, scaleBuildCost } from '../shared/feudal';
import {
  buildConciseDeptDailySummaries,
  computeCustomDeptBonuses,
  computeMilitarySummary,
  CUSTOM_DEPT_DUTIES,
  getCustomDepartmentMaxSlots,
  getRealPopulationSummary,
  getTalentOverallAbility,
  getTechBonuses,
  getTechResearchCost,
  isCustomDepartmentUnlocked,
  MILITARY_UNIT_META,
  MILITARY_UNIT_ORDER,
  POP_RATIO_COMMONER,
  POP_RATIO_SOLDIER,
  TECH_DEFINITIONS,
  TECH_ORDER,
} from '../shared/systems';
import { ensureTalentMarket } from '../shared/talent';
import type {
  CustomDepartmentDuty,
  FeudalState,
  IslandState,
  MilitaryUnitCounts,
  MilitaryUnitId,
  TechId,
} from '../shared/types';

export const RegencyAuthorityBar: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  onDelegateRegency?: (talentId: string) => void;
  onReturnFromExpedition?: () => void;
  compact?: boolean;
}> = ({ island, feudal, onDelegateRegency, onReturnFromExpedition, compact = false }) => {
  const market = ensureTalentMarket(island);
  const regency = feudal.regency;
  const isRegent = regency?.authorityHolder === 'regent' && Boolean(regency.regentTalentId);
  const [selectedTalentId, setSelectedTalentId] = useState<string>(
    () => market.directors.chancellor || market.hired[0]?.id || ''
  );

  const candidateId =
    selectedTalentId && market.hired.some((h) => h.id === selectedTalentId)
      ? selectedTalentId
      : market.directors.chancellor || market.hired[0]?.id || '';
  const previewTalent = market.hired.find((h) => h.id === candidateId) ?? null;
  const previewAbility = previewTalent ? getTalentOverallAbility(previewTalent) : 0;
  const previewLoyalty = previewTalent?.loyalty ?? 0;

  return (
    <div
      data-testid="regency-authority-banner"
      className={`rounded-xl border p-3 space-y-2.5 ${
        isRegent
          ? 'bg-[#281E12] border-[#F59E0B]/60'
          : 'bg-[#16231C] border-[#52B788]/45'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="authority-holder-badge"
              className={`text-xs font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                isRegent ? 'bg-[#451A03] text-[#FDE68A]' : 'bg-[#163022] text-[#86EFAC]'
              }`}
            >
              {isRegent
                ? `🏛️ 目前批覆權：攝政「${regency?.regentName ?? '大臣'}」代批中`
                : '👑 目前批覆權：君主親自御批'}
            </span>
            {regency?.inPersonalExpedition && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#7F1D1D] text-[#FECACA] font-bold whitespace-nowrap">
                ⚔️ 君主親征前線（{regency.expeditionTargetName ?? '外海戰線'}）
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#D9C7A3]">
            {isRegent
              ? `攝政（忠誠 ${regency?.regentLoyalty ?? 0}% · 能力 ${regency?.regentAbility ?? 0}）代理批覆奏摺與花費/增兵/稅收，君主暫不可親批奏摺。`
              : '君主親征前必須先授權一位大臣攝政代批奏摺；出征期間攝政依忠誠、能力與性格自主批覆。'}
          </p>
        </div>

        {isRegent && onReturnFromExpedition && (
          <button
            type="button"
            data-testid="return-reclaim-authority-btn"
            onClick={onReturnFromExpedition}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#D99B38] hover:bg-[#E5AA46] text-[#16110E] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            👑 回朝收回批覆權
          </button>
        )}
      </div>

      {!compact && !isRegent && onDelegateRegency && (
        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-2">
          <div className="text-xs font-bold text-[#FDE047]">📜 授權攝政大臣（君主親征前置手續）</div>
          {market.hired.length === 0 ? (
            <div className="text-[11px] text-[#FCA5A5]">
              朝中尚無已招募官員，請先至「人才市場」延攬宰相或尚書大臣再行授印。
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="選擇攝政大臣"
                  data-testid="delegate-regent-select"
                  value={candidateId}
                  onChange={(e) => setSelectedTalentId(e.target.value)}
                  className="flex-1 min-h-[44px] bg-[#1C1613] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
                >
                  {market.hired.map((h) => {
                    const ab = getTalentOverallAbility(h);
                    const loy = h.loyalty ?? 75;
                    const isChanc = market.directors.chancellor === h.id;
                    return (
                      <option key={h.id} value={h.id}>
                        {h.name} {isChanc ? '(宰相)' : ''} · 忠誠 {loy}% · 能力 {ab}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  data-testid="delegate-regency-btn"
                  disabled={!candidateId}
                  onClick={() => candidateId && onDelegateRegency(candidateId)}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#B45309] hover:bg-[#D97706] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  授印代行批覆權
                </button>
              </div>
              {previewTalent && (
                <div className="text-[11px] text-[#C4B28F] flex flex-wrap gap-x-3">
                  <span>忠誠：{previewLoyalty}% {previewLoyalty < 55 ? '⚠️ 偏低（有貪污風險）' : '✓ 忠貞可靠'}</span>
                  <span>能力：{previewAbility} {previewAbility < 52 ? '⚠️ 偏低（易誤判耗糧）' : '✓ 足以理事'}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!compact && (regency?.logs?.length ?? 0) > 0 && (
        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1">
          <div className="text-[11px] font-bold text-[#FDE047]">📋 攝政代批奏摺真實紀錄（最近 {Math.min(5, regency!.logs.length)} 筆）</div>
          <div className="space-y-1 max-h-36 overflow-y-auto custom-scroll">
            {regency!.logs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                data-testid={`regency-log-${log.id}`}
                className={`text-[11px] rounded px-2 py-1 border ${
                  log.decision === 'embezzled' || log.decision === 'blunder'
                    ? 'bg-[#2B1212] border-[#F87171]/40 text-[#FECACA]'
                    : 'bg-[#171E1A] border-[#52B788]/25 text-[#D1FAE5]'
                }`}
              >
                D{log.day} · {log.summary}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const MilitaryAndGeneralsView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  onRecruitUnit?: (unitType: MilitaryUnitId, count: number) => void;
  onTrainUnits?: () => void;
  onDelegateRegency?: (talentId: string) => void;
  onStartPersonalExpedition?: (targetId: string) => void;
  onReturnFromExpedition?: () => void;
  onDispatchGeneralCampaign?: (
    generalTalentId: string,
    targetId: string,
    commandText: string,
    units: Partial<MilitaryUnitCounts>
  ) => void;
}> = ({
  island,
  feudal,
  onRecruitUnit,
  onTrainUnits,
  onDelegateRegency,
  onStartPersonalExpedition,
  onReturnFromExpedition,
  onDispatchGeneralCampaign,
}) => {
  const market = ensureTalentMarket(island);
  const warDir = market.directors.war ? market.hired.find((h) => h.id === market.directors.war) : null;
  const warPct = warDir ? getTalentOverallAbility(warDir) : 0;
  const mil = useMemo(() => computeMilitarySummary(feudal, warPct), [feudal, warPct]);
  const isRegent = feudal.regency?.authorityHolder === 'regent';

  const [personalTargetId, setPersonalTargetId] = useState<string>(
    () => island.outposts[0]?.id || 'frontier_north'
  );
  const [generalId, setGeneralId] = useState<string>(
    () => market.directors.war || market.hired[0]?.id || ''
  );
  const [genTargetId, setGenTargetId] = useState<string>(
    () => island.outposts[0]?.id || 'frontier_north'
  );
  const [commandText, setCommandText] = useState<string>('守住要塞');
  const [committed, setCommitted] = useState<MilitaryUnitCounts>(() => ({
    infantry: Math.min(2, mil.units.infantry),
    archer: Math.min(2, mil.units.archer),
    cavalry: Math.min(1, mil.units.cavalry),
    naval: Math.min(1, mil.units.naval),
    siege: Math.min(1, mil.units.siege),
    guard: Math.min(2, mil.units.guard),
  }));

  const selectedGeneralId =
    generalId && market.hired.some((h) => h.id === generalId)
      ? generalId
      : market.directors.war || market.hired[0]?.id || '';

  const trainingLv = feudal.unitTrainingLevel ?? 0;

  return (
    <div className="space-y-3" data-testid="military-units-view">
      {/* Summary Header */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono-num">
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">兵營總編制</div>
          <div className="text-sm font-bold text-[#FDE047]">{mil.totalUnits} 營</div>
          <div className="text-[10px] text-[#A89B86]">實兵 {mil.realSoldiers.toLocaleString()} 人</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">每日軍糧總耗</div>
          <div className="text-sm font-bold text-[#FCA5A5]">{mil.dailyGrainDemand} 糧/日</div>
          <div className="text-[10px] text-[#A89B86]">1營=500士兵</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">野戰攻擊 / 城防</div>
          <div className="text-sm font-bold text-[#86EFAC]">{mil.combatPower} / {mil.defensePower}</div>
          <div className="text-[10px] text-[#A89B86]">合練+{mil.trainingBonusPct}% · 科+{mil.techBonusPct}%</div>
        </div>
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-2.5">
          <div className="text-[11px] text-[#C4B28F]">制海 / 攻城支援</div>
          <div className="text-sm font-bold text-[#7DD3FC]">{mil.navalPower} / {mil.siegePower}</div>
          <div className="text-[10px] text-[#A89B86]">水師與攻城專精</div>
        </div>
      </div>

      {/* Distinct 6 Military Units Grid (System D) */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FDE047]">⚔️ 兵部諸兵種編制與募訓（1 營 = 500 名實兵）</h3>
            <p className="text-[11px] text-[#C4B28F]">不同兵種各司其職，耗糧與攻防/水戰/攻城加成皆有區別。</p>
          </div>
          {onTrainUnits && (
            <button
              type="button"
              data-testid="train-units-btn"
              disabled={trainingLv >= 5}
              onClick={onTrainUnits}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] disabled:bg-[#26201D] disabled:text-[#7D705F] text-[#FECACA] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {trainingLv >= 5
                ? '諸兵合練已滿 Lv.5'
                : `🥁 諸兵合練 Lv.${trainingLv + 1}（金${2 * (trainingLv + 1)} 糧${80 * (trainingLv + 1)}）`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {MILITARY_UNIT_ORDER.map((id) => {
            const meta = MILITARY_UNIT_META[id];
            const cnt = mil.units[id] ?? 0;
            return (
              <div
                key={id}
                data-testid={`unit-card-${id}`}
                className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#EFE3C8]">
                      {meta.icon} {meta.name}
                    </div>
                    <div className="text-[11px] text-[#C4B28F]">{meta.roleLabel}</div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-sm font-bold text-[#FDE047]">{cnt} 營</div>
                    <div className="text-[10px] text-[#86EFAC]">{(cnt * POP_RATIO_SOLDIER).toLocaleString()} 人</div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1 text-center text-[11px] font-mono-num bg-[#1A1512] rounded-lg p-1.5">
                  <span className="text-[#FCA5A5]">日糧 {meta.dailyFood * cnt}</span>
                  <span className="text-[#86EFAC]">攻 {meta.combatPower} · 防 {meta.defensePower}</span>
                  <span className="text-[#7DD3FC]">
                    {meta.navalBonus > 0 ? `水+${meta.navalBonus}` : meta.siegeBonus >= 10 ? `城+${meta.siegeBonus}` : `城+${meta.siegeBonus}`}
                  </span>
                </div>
                {onRecruitUnit && (
                  <button
                    type="button"
                    data-testid={`recruit-unit-${id}`}
                    onClick={() => onRecruitUnit(id, 1)}
                    className="min-h-[44px] w-full py-1.5 px-2.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    招募 1 營（金{meta.costGold} 糧{meta.costFood} 木{meta.costWood} 鐵{meta.costIron}）
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* System H: Regency & Monarch Personal Expedition */}
      <RegencyAuthorityBar
        island={island}
        feudal={feudal}
        onDelegateRegency={onDelegateRegency}
        onReturnFromExpedition={onReturnFromExpedition}
      />

      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#FDE047]">👑 君主親自領兵出征（直接控制戰場）</h4>
            <p className="text-[11px] text-[#C4B28F]">
              親征與派將領不同：君主直接赴前線親控指揮，出發前必須先在上方授權大臣攝政代批朝廷奏摺。
            </p>
          </div>
          <span
            className={`text-[11px] px-2 py-0.5 rounded font-bold whitespace-nowrap ${
              isRegent ? 'bg-[#163022] text-[#86EFAC]' : 'bg-[#450A0A] text-[#FECACA]'
            }`}
          >
            {isRegent ? '✓ 已授攝政 · 可親征' : '🔒 未授攝政 · 禁出征'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            aria-label="選擇君主親征目標"
            value={personalTargetId}
            onChange={(e) => setPersonalTargetId(e.target.value)}
            className="flex-1 min-h-[44px] bg-[#120E0D] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
          >
            {island.outposts.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name}（守軍 {op.guardStrength} · {op.ownerIslandId === island.id ? '己方領地' : '外海敵壘'}）
              </option>
            ))}
          </select>
          {onStartPersonalExpedition && (
            <button
              type="button"
              data-testid="start-personal-expedition-btn"
              disabled={!isRegent}
              onClick={() => onStartPersonalExpedition(personalTargetId)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${
                isRegent
                  ? 'bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] cursor-pointer'
                  : 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
              }`}
            >
              {isRegent ? '⚔️ 君主親征出發' : '🔒 請先授權攝政'}
            </button>
          )}
        </div>
      </div>

      {/* System I: Autonomous General Dispatch with Conversational Orders */}
      <div
        data-testid="general-campaign-section"
        className="rounded-xl bg-[#141D24] border border-[#38BDF8]/40 p-3 space-y-2.5"
      >
        <div>
          <h3 className="text-sm font-bold text-[#7DD3FC]">🎖️ 遣將自主出征（對話手諭下令 / 完全自主決戰）</h3>
          <p className="text-[11px] text-[#C4B28F] mt-0.5">
            派將領出征時君主不直接微操軍隊，僅能以對話手諭下令或留白交由將領依能力、忠誠與性格全權臨機決斷。
          </p>
        </div>

        {market.hired.length === 0 ? (
          <div className="text-xs text-[#FCA5A5]">
            尚無可領兵之已招募官員，請先至「人才市場」延攬將才。
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                aria-label="選擇統帥將領"
                data-testid="general-select"
                value={selectedGeneralId}
                onChange={(e) => setGeneralId(e.target.value)}
                className="min-h-[44px] bg-[#120E0D] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
              >
                {market.hired.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}（能力 {getTalentOverallAbility(g)} · 忠誠 {g.loyalty ?? 75}%）
                  </option>
                ))}
              </select>
              <select
                aria-label="選擇遠征戰區"
                data-testid="general-target-select"
                value={genTargetId}
                onChange={(e) => setGenTargetId(e.target.value)}
                className="min-h-[44px] bg-[#120E0D] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
              >
                {island.outposts.map((op) => (
                  <option key={op.id} value={op.id}>
                    目標：{op.name}（敵防 {op.guardStrength}）
                  </option>
                ))}
                <option value="north_sea_pirates">目標：北海海寇巢穴（敵防 95）</option>
              </select>
            </div>

            {/* Troop Commitment Selector */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {MILITARY_UNIT_ORDER.map((uid) => {
                const avail = mil.units[uid] ?? 0;
                const val = Math.min(avail, committed[uid] ?? 0);
                return (
                  <div key={uid} className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-1.5 text-center">
                    <div className="text-[10px] text-[#C4B28F] truncate">
                      {MILITARY_UNIT_META[uid].icon} {MILITARY_UNIT_META[uid].name.slice(0, 2)} ({avail})
                    </div>
                    <div className="flex items-center justify-center gap-1 mt-1">
                      <button
                        type="button"
                        onClick={() => setCommitted((p) => ({ ...p, [uid]: Math.max(0, (p[uid] ?? 0) - 1) }))}
                        className="w-6 h-6 rounded bg-[#26201D] text-xs font-bold text-[#EFE3C8] cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono-num text-xs font-bold text-[#FDE047] w-4">{val}</span>
                      <button
                        type="button"
                        onClick={() => setCommitted((p) => ({ ...p, [uid]: Math.min(avail, (p[uid] ?? 0) + 1) }))}
                        className="w-6 h-6 rounded bg-[#26201D] text-xs font-bold text-[#EFE3C8] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Conversational Command Input + Quick Chips */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {['守住要塞', '攻打北島', '寡不敵眾就撤退', '保護補給線', ''].map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`general-preset-${idx}`}
                    onClick={() => setCommandText(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                      commandText === preset
                        ? 'bg-[#38BDF8] text-[#0F172A]'
                        : 'bg-[#1C2730] text-[#BAE6FD] border border-[#38BDF8]/30'
                    }`}
                  >
                    {preset || '（留白 · 全權自主）'}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-testid="general-command-input"
                  value={commandText}
                  onChange={(e) => setCommandText(e.target.value)}
                  maxLength={60}
                  placeholder="輸入手諭（如：寡不敵眾就撤退；留白則由將領全權自主）"
                  className="flex-1 min-h-[44px] bg-[#120E0D] border border-[#D9C7A3]/25 rounded-lg px-3 py-2 text-xs text-[#EFE3C8] select-text"
                />
                {onDispatchGeneralCampaign && (
                  <button
                    type="button"
                    data-testid="dispatch-general-btn"
                    onClick={() => {
                      const payload: Partial<MilitaryUnitCounts> = {};
                      let total = 0;
                      for (const uid of MILITARY_UNIT_ORDER) {
                        const amt = Math.min(mil.units[uid] ?? 0, committed[uid] ?? 0);
                        if (amt > 0) {
                          payload[uid] = amt;
                          total += amt;
                        }
                      }
                      if (total === 0) {
                        const firstAvail = MILITARY_UNIT_ORDER.find((uid) => (mil.units[uid] ?? 0) > 0);
                        if (firstAvail) payload[firstAvail] = 1;
                      }
                      onDispatchGeneralCampaign(selectedGeneralId, genTargetId, commandText, payload);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    🐎 授印出戰
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* General Autonomous Decisions & Battle Log */}
        {(feudal.generalCampaigns?.length ?? 0) > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-bold text-[#BAE6FD]">📜 將領出征手諭與自主決策戰報</div>
            {feudal.generalCampaigns!.slice(0, 4).map((camp) => (
              <div
                key={camp.id}
                data-testid={`general-campaign-log-${camp.id}`}
                className="rounded-lg bg-[#120E0D] border border-[#38BDF8]/25 p-2.5 space-y-1 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-bold text-[#FDE047]">
                    D{camp.day} · {camp.generalName}（能力{camp.abilityScore}·忠誠{camp.loyalty}%）→ {camp.targetName}
                  </span>
                  <span className="text-[11px] font-mono-num text-[#7DD3FC]">
                    我 {camp.totalCommittedPower} vs 敵 {camp.enemyStrength}
                  </span>
                </div>
                <div className="text-[11px] text-[#BAE6FD]">
                  主君下令：<strong>「{camp.commandText}」</strong>
                </div>
                {camp.decisions.map((d, idx) => (
                  <div key={idx} className="text-[11px] text-[#D9C7A3]">• 臨機決斷：{d}</div>
                ))}
                <div className="text-xs font-bold text-[#86EFAC] pt-0.5">{camp.outcomeSummary}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const TechTreeView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  onResearchTech?: (techId: TechId) => void;
}> = ({ island, feudal, onResearchTech }) => {
  const bonuses = getTechBonuses(feudal.techLevels);
  const kp = island.civilization.knowledgePoints;

  return (
    <div className="space-y-3" data-testid="tech-tree-view">
      <div className="rounded-xl bg-[#16221C] border border-[#52B788]/45 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#86EFAC]">🔬 格物致知 · 生產力優先科技樹</h3>
            <p className="text-[11px] text-[#D1FAE5]/85">
              以農耕、採掘、營造、省柴烹飪、車船漕運與行政效率為核心，實質增產降耗。
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#120E0D] border border-[#FDE047]/40 text-xs font-mono-num font-bold text-[#FDE047] whitespace-nowrap">
            知識點數：{kp}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] font-mono-num text-[#EFE3C8]">
          <span className="bg-[#120E0D] rounded px-2 py-1">🌾 農產 +{bonuses.farmingPct}%</span>
          <span className="bg-[#120E0D] rounded px-2 py-1">⛏️ 採礦 +{bonuses.miningPct}%</span>
          <span className="bg-[#120E0D] rounded px-2 py-1">🏗️ 營造省料 -{bonuses.buildDiscountPct}%</span>
          <span className="bg-[#120E0D] rounded px-2 py-1">🍲 省糧省柴 -{bonuses.grainSavingPct}%</span>
          <span className="bg-[#120E0D] rounded px-2 py-1">🚜 移速/商貿 +{bonuses.speedBonusPct}%</span>
          <span className="bg-[#120E0D] rounded px-2 py-1">📜 稅收 +{bonuses.taxBonusPct}% · 兵戰 +{bonuses.militaryPowerPct}%</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {TECH_ORDER.map((techId) => {
          const def = TECH_DEFINITIONS[techId];
          const lv = feudal.techLevels?.[techId] ?? 0;
          const maxed = lv >= def.maxLevel;
          const cost = getTechResearchCost(techId, lv);
          const tr = island.civilization.treasury;
          const canAfford =
            !maxed &&
            kp >= cost.knowledge &&
            tr.wood >= cost.wood &&
            tr.stone >= cost.stone &&
            tr.iron >= cost.iron &&
            tr.gold >= cost.gold;

          return (
            <div
              key={techId}
              data-testid={`tech-card-${techId}`}
              className={`rounded-xl border p-3 flex flex-col gap-2 ${
                def.category === 'military'
                  ? 'bg-[#1E1515] border-[#FCA5A5]/30'
                  : 'bg-[#1A1512] border-[#D9C7A3]/25'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#FDE047]">
                    {def.icon} {def.name}
                    <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[#26201D] text-[#D9C7A3]">
                      {def.category === 'productivity' ? '生產科技' : '軍事科技'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#C4B28F] mt-0.5">{def.summary}</div>
                </div>
                <span className="text-xs font-mono-num font-bold px-2 py-0.5 rounded bg-[#163022] text-[#86EFAC] shrink-0">
                  Lv.{lv}/{def.maxLevel}
                </span>
              </div>

              <div className="text-[11px] text-[#7DD3FC] font-semibold">效果：{def.perLevelEffect}</div>

              {onResearchTech && (
                <button
                  type="button"
                  data-testid={`research-tech-${techId}`}
                  disabled={maxed || !canAfford}
                  onClick={() => onResearchTech(techId)}
                  className={`min-h-[44px] w-full py-1.5 px-2.5 rounded-lg text-xs font-bold mt-auto ${
                    maxed
                      ? 'bg-[#163022] text-[#86EFAC] cursor-default'
                      : canAfford
                        ? 'bg-[#D99B38] hover:bg-[#E5AA46] text-[#16110E] cursor-pointer'
                        : 'bg-[#26201D] text-[#8A7D6B] cursor-not-allowed'
                  }`}
                >
                  {maxed
                    ? '✓ 已研發滿級'
                    : `研發 Lv.${lv + 1}（知${cost.knowledge} 木${cost.wood} 石${cost.stone} 鐵${cost.iron} 金${cost.gold}）`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CustomDeptsAndRequestsView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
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
}> = ({ island, feudal, onResolveDeptRequest, onCreateCustomDept, onManageCustomDept }) => {
  const market = ensureTalentMarket(island);
  const summaries =
    feudal.deptDailySummaries && feudal.deptDailySummaries.length > 0
      ? feudal.deptDailySummaries
      : buildConciseDeptDailySummaries(island, feudal, market);
  const pendingReqs = (feudal.deptRequests ?? []).filter((r) => r.status === 'pending');
  const resolvedReqs = (feudal.deptRequests ?? []).filter((r) => r.status !== 'pending');
  const customDepts = feudal.customDepartments ?? [];
  const customBonuses = computeCustomDeptBonuses(customDepts);
  const unlock = isCustomDepartmentUnlocked(island);
  const maxSlots = getCustomDepartmentMaxSlots(feudal);

  const [newName, setNewName] = useState('水利督辦署');
  const [newDuty, setNewDuty] = useState<CustomDepartmentDuty>('farming');
  const [newDirector, setNewDirector] = useState<string>(market.hired[0]?.id ?? '');
  const [newStaff, setNewStaff] = useState<number>(15);

  return (
    <div className="space-y-3" data-testid="depts-and-requests-view">
      {/* Division of Labor Principle: Concise Department Summaries */}
      <div className="rounded-xl bg-[#161E24] border border-[#7DD3FC]/35 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#7DD3FC]">🏛️ 分權治國 · 各部日常運作摘要（例外彙報制）</h3>
          <span className="text-[11px] text-[#BAE6FD]">各部每日繁瑣細務由官員自辦，僅彙整摘要與重大需求呈報君主</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {summaries.map((s) => (
            <div key={s.deptId} className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2.5 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-[#EFE3C8]">{s.deptName}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                    s.exceptionCount > 0 ? 'bg-[#451A03] text-[#FDE68A]' : 'bg-[#163022] text-[#86EFAC]'
                  }`}
                >
                  {s.exceptionCount > 0 ? `待批例外 ${s.exceptionCount} 件` : '運作正常'}
                </span>
              </div>
              <div className="text-[11px] text-[#C4B28F]">主管：{s.directorName} · {s.summary}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Department Requests Queue (System G) */}
      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/40 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FDE047]">📩 各部門實務需求清單（{pendingReqs.length} 件待核）</h3>
          <span className="text-[11px] text-[#C4B28F]">部門視領地現況主動提請施工或募兵</span>
        </div>

        {pendingReqs.length === 0 ? (
          <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-3 text-xs text-[#C4B28F]">
            目前所有部門需求均已處置完畢，每日結算後將依領地狀況呈上新需求。
          </div>
        ) : (
          <div className="space-y-2">
            {pendingReqs.map((req) => {
              const tr = island.civilization.treasury;
              const affordable =
                tr.gold >= req.costGold &&
                tr.wood >= req.costWood &&
                tr.stone >= req.costStone &&
                tr.iron >= req.costIron &&
                tr.food >= req.costFood;
              return (
                <div
                  key={req.id}
                  data-testid={`dept-request-${req.id}`}
                  className="rounded-xl bg-[#120E0D] border border-[#D99B38]/35 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#FDE047]">{req.deptName} · {req.title}</div>
                      <div className="text-[11px] text-[#C4B28F] mt-0.5">{req.description}</div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#451A03] text-[#FDE68A] shrink-0">
                      D{req.createdDay} 呈報
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 text-[11px] font-mono-num">
                    <span className="text-[#FDBA74]">
                      需費：{req.costGold > 0 ? `金${req.costGold} ` : ''}
                      {req.costWood > 0 ? `木${req.costWood} ` : ''}
                      {req.costStone > 0 ? `石${req.costStone} ` : ''}
                      {req.costIron > 0 ? `鐵${req.costIron} ` : ''}
                      {req.costFood > 0 ? `糧${req.costFood}` : ''}
                    </span>
                    <span className="text-[#86EFAC]">效果：{req.rewardSummary}</span>
                  </div>
                  {onResolveDeptRequest && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-testid={`fulfill-request-${req.id}`}
                        disabled={!affordable}
                        onClick={() => onResolveDeptRequest(req.id, 'fulfill')}
                        className={`min-h-[44px] flex-1 px-3 py-1.5 rounded-lg text-xs font-bold ${
                          affordable
                            ? 'bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] cursor-pointer'
                            : 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
                        }`}
                      >
                        ✅ 核准撥款執行
                      </button>
                      <button
                        type="button"
                        data-testid={`defer-request-${req.id}`}
                        onClick={() => onResolveDeptRequest(req.id, 'defer')}
                        className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#26201D] hover:bg-[#352C28] text-[#D9C7A3] text-xs font-bold cursor-pointer"
                      >
                        暫緩
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {resolvedReqs.length > 0 && (
          <div className="text-[11px] text-[#A89B86] space-y-0.5 pt-1">
            <div className="font-bold text-[#C4B28F]">近期已處置需求：</div>
            {resolvedReqs.slice(0, 3).map((r) => (
              <div key={r.id}>• {r.title} — {r.resolvedNote ?? r.status}</div>
            ))}
          </div>
        )}
      </div>

      {/* Open Custom Department Creation & Management */}
      <div
        data-testid="custom-departments-section"
        className="rounded-xl bg-[#191522] border border-[#C084FC]/40 p-3 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#E9D5FF]">✨ 自創獨立部門（超越固定六部）</h3>
            <p className="text-[11px] text-[#D8B4FE]/80">
              可自由命名全新部門，指派主管與書吏編制，依職責實質提升全國產量或減費（目前 {customDepts.length}/{maxSlots} 署）。
            </p>
          </div>
          <span className="text-[11px] font-mono-num text-[#FDE047]">
            總日薪：{customBonuses.totalSalaryGold}金 / {customBonuses.totalSalaryFood}糧
          </span>
        </div>

        {onCreateCustomDept && (
          <div className="rounded-lg bg-[#120E0D] border border-[#C084FC]/25 p-3 space-y-2.5">
            {!unlock.unlocked ? (
              <div className="text-xs text-[#FCA5A5]">🔒 {unlock.reason}</div>
            ) : customDepts.length >= maxSlots ? (
              <div className="text-xs text-[#FDE68A]">
                已達自創部門上限（{maxSlots} 個），可前往「格物科技」研發「考成行政」擴充上限。
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    data-testid="custom-dept-name-input"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    maxLength={20}
                    placeholder="自訂部門名稱（例：江南織造署）"
                    className="min-h-[44px] bg-[#1C1613] border border-[#D9C7A3]/25 rounded-lg px-3 py-2 text-xs text-[#EFE3C8] select-text"
                  />
                  <select
                    aria-label="選擇自創部門職責"
                    data-testid="custom-dept-duty-select"
                    value={newDuty}
                    onChange={(e) => setNewDuty(e.target.value as CustomDepartmentDuty)}
                    className="min-h-[44px] bg-[#1C1613] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
                  >
                    {(Object.keys(CUSTOM_DEPT_DUTIES) as CustomDepartmentDuty[]).map((dk) => (
                      <option key={dk} value={dk}>
                        {CUSTOM_DEPT_DUTIES[dk].icon} {CUSTOM_DEPT_DUTIES[dk].label}（{CUSTOM_DEPT_DUTIES[dk].effectDesc}）
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <select
                    aria-label="選擇自創部門主管"
                    data-testid="custom-dept-director-select"
                    value={newDirector}
                    onChange={(e) => setNewDirector(e.target.value)}
                    className="min-h-[44px] bg-[#1C1613] border border-[#D9C7A3]/25 rounded-lg px-2.5 py-2 text-xs text-[#EFE3C8]"
                  >
                    <option value="">暫不派主管（由書吏代理）</option>
                    {market.hired.map((h) => (
                      <option key={h.id} value={h.id}>
                        主管：{h.name}（能力 {getTalentOverallAbility(h)}）
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2 text-xs text-[#EFE3C8] bg-[#1C1613] rounded-lg px-3 py-2 min-h-[44px]">
                    <span className="whitespace-nowrap">職員：{newStaff} 名</span>
                    <input
                      type="range"
                      min={5}
                      max={60}
                      step={5}
                      value={newStaff}
                      onChange={(e) => setNewStaff(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="text-[11px] font-mono-num text-[#FDE047] whitespace-nowrap">
                      日薪 {Math.max(1, Math.floor(newStaff / 15))}金 {newStaff * 2}糧
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="create-custom-dept-btn"
                  onClick={() => onCreateCustomDept(newName, newDirector || null, newStaff, newDuty)}
                  className="min-h-[44px] w-full py-2 px-3 rounded-lg bg-[#7E22CE] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
                >
                  🏛️ 設立新部門「{newName || '新署'}」（開署費 金2 木100）
                </button>
              </>
            )}
          </div>
        )}

        {customDepts.length > 0 && (
          <div className="space-y-2">
            {customDepts.map((cd) => {
              const duty = CUSTOM_DEPT_DUTIES[cd.dutyKind];
              return (
                <div
                  key={cd.id}
                  data-testid={`custom-dept-card-${cd.id}`}
                  className="rounded-xl bg-[#120E0D] border border-[#C084FC]/35 p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#E9D5FF]">
                        {duty.icon} {cd.name}
                      </div>
                      <div className="text-[11px] text-[#C4B28F]">
                        主管：{cd.directorName ?? '署內代理'} · 職員 {cd.staffCount} 名 · 職責：{duty.label}（<strong className="text-[#86EFAC]">+{cd.bonusPct}%</strong>）
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num text-[#FDBA74]">
                      日薪 {cd.dailySalaryGold}金 {cd.dailySalaryFood}糧
                    </span>
                  </div>
                  {onManageCustomDept && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onManageCustomDept(cd.id, 'adjust_staff', 5)}
                        className="px-2.5 py-1 rounded bg-[#2B4C35] text-[#D1FAE5] text-[11px] font-bold cursor-pointer"
                      >
                        +5 職員
                      </button>
                      <button
                        type="button"
                        onClick={() => onManageCustomDept(cd.id, 'adjust_staff', -5)}
                        className="px-2.5 py-1 rounded bg-[#26201D] text-[#D9C7A3] text-[11px] font-bold cursor-pointer"
                      >
                        -5 職員
                      </button>
                      <button
                        type="button"
                        onClick={() => onManageCustomDept(cd.id, 'dissolve')}
                        className="ml-auto px-2.5 py-1 rounded bg-[#7F1D1D] text-[#FECACA] text-[11px] font-bold cursor-pointer"
                      >
                        裁撤
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ScaledPopulationSection: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  onExpandUrbanCharter?: (action: 'upgrade_charter' | 'invite_settlers') => void;
}> = ({ island, feudal, onExpandUrbanCharter }) => {
  const pop = useMemo(() => getRealPopulationSummary(island, feudal), [island, feudal]);
  const pctTowardMillion = Math.min(100, Math.round((pop.realTotalPopulation / pop.targetPopulation) * 100));
  const worksPct = getWorksBuildCostMultiplier(feudal, 0);
  const nextLv = (feudal.urbanCharterLevel ?? 0) + 1;
  const cWood = scaleBuildCost(180 * nextLv, worksPct);
  const cStone = scaleBuildCost(120 * nextLv, worksPct);
  const cGold = scaleBuildCost(1 + Math.floor(nextLv / 2), worksPct);

  return (
    <div
      data-testid="scaled-population-section"
      className="rounded-xl bg-[#142026] border border-[#38BDF8]/45 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#7DD3FC]">👥 國家人口規模與代表比例機制</h3>
          <p className="text-[11px] text-[#BAE6FD]">
            國家總人口採用分層代表比例，糧食、稅收、住房、職位與民心皆按「真實總人口」核算，目標可突破 1,000,000 人大國！
          </p>
        </div>
        <span
          data-testid="real-total-population-value"
          className="text-sm md:text-base font-mono-num font-bold px-2.5 py-1 rounded-lg bg-[#0F172A] border border-[#FDE047]/45 text-[#FDE047] whitespace-nowrap"
        >
          實有 {pop.realTotalPopulation.toLocaleString()} 人
        </span>
      </div>

      {/* Explicit Ratio Legend */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono-num">
        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2">
          <div className="text-[#FDE047] font-bold">官員 1 : 1（具名個人）</div>
          <div className="text-[#EFE3C8] mt-0.5">
            {pop.officialCount} 位具名大臣 = <strong>{pop.officialCount.toLocaleString()} 人</strong>
          </div>
        </div>
        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2">
          <div className="text-[#86EFAC] font-bold">平民 1 : 1,000</div>
          <div className="text-[#EFE3C8] mt-0.5">
            {pop.commonerUnits.toLocaleString()} 平民代表 = <strong>{pop.realCommoners.toLocaleString()} 人</strong>
          </div>
        </div>
        <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2">
          <div className="text-[#FCA5A5] font-bold">士兵 1 : 500</div>
          <div className="text-[#EFE3C8] mt-0.5">
            {pop.soldierUnits} 營單位 = <strong>{pop.realSoldiers.toLocaleString()} 人</strong>
          </div>
        </div>
      </div>

      {/* Progress to 1,000,000 + Real Housing Cap */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] font-mono-num text-[#D9C7A3]">
          <span>百萬大國進度（目標 {pop.targetPopulation.toLocaleString()} 人）</span>
          <span>
            真實住房容量：{pop.realHousingCapacity.toLocaleString()} 人（{pctTowardMillion}%）
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#120E0D] overflow-hidden border border-[#D9C7A3]/20">
          <div
            className="h-full bg-gradient-to-r from-[#38BDF8] to-[#52B788] transition-all"
            style={{ width: `${Math.max(3, pctTowardMillion)}%` }}
          />
        </div>
      </div>

      {onExpandUrbanCharter && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            data-testid="upgrade-urban-charter-btn"
            disabled={(feudal.urbanCharterLevel ?? 0) >= 8}
            onClick={() => onExpandUrbanCharter('upgrade_charter')}
            className="min-h-[44px] py-2 px-3 rounded-lg bg-[#2B4C35] hover:bg-[#366143] disabled:bg-[#26201D] disabled:text-[#7D705F] text-[#D1FAE5] text-xs font-bold cursor-pointer"
          >
            {(feudal.urbanCharterLevel ?? 0) >= 8
              ? '都城坊市已達最高 Lv.8'
              : `🏙️ 擴建都城坊市 Lv.${nextLv} (+160,000容/+120,000人 · 木${cWood} 石${cStone} 金${cGold})`}
          </button>
          <button
            type="button"
            data-testid="invite-settlers-btn"
            onClick={() => onExpandUrbanCharter('invite_settlers')}
            className="min-h-[44px] py-2 px-3 rounded-lg bg-[#355E72] hover:bg-[#41728A] text-white text-xs font-bold cursor-pointer"
          >
            ⛵ 招撫遷民入籍 (+80,000人 · 糧240 金1)
          </button>
        </div>
      )}
    </div>
  );
};

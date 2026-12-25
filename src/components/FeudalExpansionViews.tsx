import React from 'react';
import {
  COMMONER_HOUSING_TIERS,
  computeDailyFarmingReport,
  computeDailyGrainDemand,
  createInitialFarmingState,
  FARMING_FACILITY_META,
  FORTRESS_TIERS,
  getWorksBuildCostMultiplier,
  scaleBuildCost,
} from '../shared/feudal';
import { CITY_TEMPLATES } from '../shared/rules';
import { getDirectorEffectiveBonus } from '../shared/talent';
import type {
  FeudalRebellionChoice,
  FeudalState,
  IslandState,
  MemorialKind,
} from '../shared/types';

export const RebellionCrisisBanner: React.FC<{
  feudal: FeudalState;
  onRespondRebellion?: (choice: FeudalRebellionChoice) => void;
}> = ({ feudal, onRespondRebellion }) => {
  const reb = feudal.activeRebellion;
  if (!reb) return null;

  return (
    <div
      data-testid="active-rebellion-banner"
      className="rounded-xl bg-[#450A0A]/90 border-2 border-[#EF4444] p-3 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-[#FECACA]">
            🔥 民變造反危機（第 {reb.triggeredDay} 天爆發）
          </div>
          <div className="text-xs text-[#FCA5A5] mt-0.5">
            {reb.reason} 已損糧食 <strong className="font-mono-num">{reb.lostFood}</strong>，全島防禦暫降 <strong className="font-mono-num">-{reb.defensePenaltyPct}%</strong>！
          </div>
        </div>
      </div>
      {onRespondRebellion && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            data-testid="rebellion-choice-lower_tax"
            onClick={() => onRespondRebellion('lower_tax')}
            className="py-1.5 px-2.5 rounded-lg bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] text-xs font-bold cursor-pointer"
          >
            📜 下詔降稅至 5% 安撫
          </button>
          <button
            type="button"
            data-testid="rebellion-choice-granary_relief"
            onClick={() => onRespondRebellion('granary_relief')}
            className="py-1.5 px-2.5 rounded-lg bg-[#B45309] hover:bg-[#D97706] text-white text-xs font-bold cursor-pointer"
          >
            🌾 開倉賑濟（200糧 2金）
          </button>
          <button
            type="button"
            data-testid="rebellion-choice-military_suppress"
            onClick={() => onRespondRebellion('military_suppress')}
            className="py-1.5 px-2.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-[#FEE2E2] text-xs font-bold cursor-pointer"
          >
            ⚔️ 派軍武力鎮壓（損兵減心）
          </button>
        </div>
      )}
    </div>
  );
};

export const MemorialInboxView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  onConsultMemorial?: (memorialId: string) => void;
  onResolveMemorial?: (memorialId: string, decision: 'approve' | 'reject') => void;
  onDraftMemorial?: (kind: MemorialKind) => void;
  onReturnFromExpedition?: () => void;
}> = ({ island, feudal, onConsultMemorial, onResolveMemorial, onDraftMemorial, onReturnFromExpedition }) => {
  const memorials = feudal.government?.memorials ?? [];
  const treasury = island.civilization.treasury;
  const regency = feudal.regency;
  const isRegentHolding = regency?.authorityHolder === 'regent';

  return (
    <div className="space-y-3" data-testid="memorial-inbox-view">
      <div className="rounded-xl bg-[#1A1512] border border-[#D99B38]/35 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FDE047]">📜 奏摺上書與跨部議論收件匣</h3>
            <p className="text-[11px] text-[#C4B28F] mt-0.5">
              可先點擊「諮詢戶部並發起跨部議論」檢視各部官員實數評估，再批覆批准或駁回。
            </p>
          </div>
        </div>
        {onDraftMemorial && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(
              [
                ['expand_army', '⚔️ 兵部擴軍奏'],
                ['open_ranch', '🌾 司農闢田畜牧奏'],
                ['build_fortress', '🏯 工兵築要塞奏'],
                ['relief_granary', '🏮 禮部賑濟奏'],
                ['tax_reform', '💰 戶部整稅奏'],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                data-testid={`draft-memorial-${kind}`}
                onClick={() => onDraftMemorial(kind)}
                className="px-2.5 py-1 rounded-lg bg-[#27201B] hover:bg-[#362C24] border border-[#D9C7A3]/25 text-[#EFE3C8] text-[11px] font-semibold cursor-pointer"
              >
                + 呈遞{label}
              </button>
            ))}
          </div>
        )}
        {isRegentHolding && (
          <div
            data-testid="memorial-regency-lock-notice"
            className="rounded-lg bg-[#451A03]/90 border border-[#F59E0B]/55 px-3 py-2 text-xs text-[#FDE68A] font-semibold flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              🏛️ 目前批覆權已移交攝政「{regency?.regentName ?? '大臣'}」代為執掌（忠誠 {regency?.regentLoyalty ?? 0}% · 能力 {regency?.regentAbility ?? 0}）。君主需先「回朝收回御批權」方可親自批准或駁回奏摺。
            </span>
            {onReturnFromExpedition && (
              <button
                type="button"
                data-testid="memorial-reclaim-authority-btn"
                onClick={onReturnFromExpedition}
                className="px-3 py-1 rounded-lg bg-[#D97706] hover:bg-[#F59E0B] border border-[#FEF08A] text-[#1C1208] font-bold text-[11px] shrink-0 cursor-pointer"
              >
                👑 回朝收回御批權
              </button>
            )}
          </div>
        )}
      </div>

      {memorials.length === 0 ? (
        <div className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/15 p-6 text-center text-xs text-[#C4B28F]">
          目前暫無待處理奏摺，可點擊上方按鈕召各部上書建言。
        </div>
      ) : (
        <div className="space-y-3">
          {memorials.map((m) => {
            const isResolved = m.status === 'approved' || m.status === 'rejected';
            const canAfford =
              treasury.gold >= m.costGold &&
              treasury.food >= m.costFood &&
              treasury.wood >= m.costWood &&
              treasury.iron >= m.costIron;

            return (
              <div
                key={m.id}
                data-testid={`memorial-card-${m.id}`}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  m.status === 'approved'
                    ? 'bg-[#14231A] border-[#52B788]/45'
                    : m.status === 'rejected'
                      ? 'bg-[#211515] border-[#FCA5A5]/30'
                      : 'bg-[#1A1512] border-[#D99B38]/45'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#FDE047]">{m.title}</div>
                    <div className="text-[11px] text-[#C4B28F] mt-0.5">
                      第 {m.day} 天 · 上書官員：<strong className="text-[#EFE3C8]">{m.proposerName}</strong>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded font-bold shrink-0 ${
                      m.status === 'approved'
                        ? 'bg-[#163022] text-[#86EFAC]'
                        : m.status === 'rejected'
                          ? 'bg-[#450A0A] text-[#FECACA]'
                          : m.status === 'debated'
                            ? 'bg-[#1E3A8A] text-[#DBEAFE]'
                            : 'bg-[#451A03] text-[#FDE68A]'
                    }`}
                  >
                    {m.status === 'approved'
                      ? '✅ 已準奏施行'
                      : m.status === 'rejected'
                        ? '❌ 已駁回'
                        : m.status === 'debated'
                          ? '🗣️ 已完成跨部議論'
                          : '📩 待審批'}
                  </span>
                </div>

                <div className="text-xs text-[#EFE3C8] leading-relaxed">{m.reason}</div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2 space-y-1">
                    <div className="font-bold text-[#FDBA74]">所需代價</div>
                    <div className="font-mono-num text-[#EFE3C8] flex flex-wrap gap-x-2.5">
                      {m.costGold > 0 && <span>金 {m.costGold}</span>}
                      {m.costIron > 0 && <span>鐵 {m.costIron}</span>}
                      {m.costWood > 0 && <span>木 {m.costWood}</span>}
                      {m.costFood > 0 && <span>糧 {m.costFood}</span>}
                      {m.costFarmers > 0 && <span className="text-[#FCA5A5]">抽調農夫 {m.costFarmers} 人</span>}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 p-2 space-y-0.5">
                    <div className="font-bold text-[#86EFAC]">預期實質影響</div>
                    {m.expectedEffects.map((ef, idx) => (
                      <div key={idx} className="text-[#D9C7A3]">• {ef}</div>
                    ))}
                  </div>
                </div>

                {m.consultedTreasury && (
                  <div
                    data-testid={`memorial-treasury-${m.id}`}
                    className="rounded-lg bg-[#17211B] border border-[#52B788]/40 px-2.5 py-2 text-xs text-[#D1FAE5]"
                  >
                    💰{' '}
                    {m.consultedTreasury.note.startsWith('(D')
                      ? m.consultedTreasury.note
                      : `(D${m.consultedTreasury.consultedDay ?? m.day}核算) ${m.consultedTreasury.note}`}
                  </div>
                )}

                {m.opinions.length > 0 && (
                  <div
                    data-testid={`memorial-opinions-${m.id}`}
                    className="grid grid-cols-1 md:grid-cols-2 gap-2"
                  >
                    {m.opinions.map((op, i) => (
                      <div
                        key={i}
                        className={`rounded-lg border p-2.5 space-y-1 text-xs ${
                          op.stance === 'support'
                            ? 'bg-[#122017] border-[#52B788]/40'
                            : op.stance === 'oppose'
                              ? 'bg-[#281313] border-[#F87171]/45'
                              : 'bg-[#241B10] border-[#F59E0B]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-[#EFE3C8]">
                            {op.departmentName}（{op.officialName}）
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                              op.stance === 'support'
                                ? 'bg-[#163022] text-[#86EFAC]'
                                : op.stance === 'oppose'
                                  ? 'bg-[#450A0A] text-[#FECACA]'
                                  : 'bg-[#451A03] text-[#FDE68A]'
                            }`}
                          >
                            {op.stance === 'support' ? '贊成' : op.stance === 'oppose' ? '反對' : '謹慎提醒'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#D9C7A3] leading-snug">{op.summary}</div>
                        <div className="text-[11px] font-mono-num text-[#7DD3FC]">{op.numbersText}</div>
                      </div>
                    ))}
                  </div>
                )}

                {m.resolutionNote && (
                  <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 px-2.5 py-1.5 text-xs text-[#FDE68A]">
                    {m.resolutionNote}
                  </div>
                )}

                {!isResolved && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onConsultMemorial && (
                      <button
                        type="button"
                        data-testid={`consult-memorial-btn-${m.id}`}
                        onClick={() => onConsultMemorial(m.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1D4ED8] text-[#DBEAFE] text-xs font-bold cursor-pointer"
                      >
                        🔍 {m.opinions.length > 0 ? '重新試算跨部意見' : '諮詢戶部並發起跨部議論'}
                      </button>
                    )}
                    {onResolveMemorial && (
                      <>
                        <button
                          type="button"
                          data-testid={`approve-memorial-btn-${m.id}`}
                          disabled={!canAfford || isRegentHolding}
                          onClick={() => onResolveMemorial(m.id, 'approve')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            canAfford && !isRegentHolding
                              ? 'bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] cursor-pointer'
                              : 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
                          }`}
                        >
                          {isRegentHolding ? '🔒 攝政代批中' : '✅ 批准執行'}
                        </button>
                        <button
                          type="button"
                          data-testid={`reject-memorial-btn-${m.id}`}
                          disabled={isRegentHolding}
                          onClick={() => onResolveMemorial(m.id, 'reject')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            isRegentHolding
                              ? 'bg-[#26201D] text-[#7D705F] cursor-not-allowed'
                              : 'bg-[#7F1D1D] hover:bg-[#991B1B] text-[#FECACA] cursor-pointer'
                          }`}
                        >
                          ❌ 駁回此奏
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const CitiesAndFortressesView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  worksPct: number;
  onFoundCity?: (templateId: string) => void;
  onUpgradeCity?: (cityId: string, action: 'upgrade_city' | 'build_house' | 'upgrade_house') => void;
  onBuildFortress?: (cityId?: string) => void;
  onUpgradeFortress?: (fortressId: string, action: 'upgrade' | 'reinforce') => void;
  onTravelToSite?: (x: number, y: number, label: string) => void;
  onOpenWorldMap?: () => void;
}> = ({
  feudal,
  worksPct,
  onFoundCity,
  onUpgradeCity,
  onBuildFortress,
  onUpgradeFortress,
  onTravelToSite,
  onOpenWorldMap,
}) => {
  const cities = feudal.cities ?? [];
  const fortresses = feudal.fortresses ?? [];
  const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
  const fortBaseTier = FORTRESS_TIERS[0];

  return (
    <div className="space-y-3" data-testid="empire-cities-view">
      <div className="rounded-xl bg-[#1A1512] border border-[#7DD3FC]/35 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[#D9C7A3]">
          世界已擴展至 <strong className="text-[#7DD3FC]">12800 × 9200</strong>，可於邊疆建立新城市並興建獨立軍事要塞。
        </div>
        {onOpenWorldMap && (
          <button
            type="button"
            onClick={onOpenWorldMap}
            className="px-3 py-1.5 rounded-lg bg-[#164E63] hover:bg-[#1E6680] text-[#E0F2FE] text-xs font-bold cursor-pointer"
          >
            🗺️ 開啟世界大地圖
          </button>
        )}
      </div>

      {/* City Templates / Founded Cities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {CITY_TEMPLATES.map((tpl) => {
          const city = cities.find((c) => c.id === tpl.id);
          const cWood = scaleBuildCost(tpl.costWood, costMult);
          const cStone = scaleBuildCost(tpl.costStone, costMult);
          const cIron = scaleBuildCost(tpl.costIron, costMult);
          const cGold = scaleBuildCost(tpl.costGold, costMult);

          if (!city) {
            return (
              <div
                key={tpl.id}
                data-testid={`city-template-${tpl.id}`}
                className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#EFE3C8]">📍 {tpl.name}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#26201D] text-[#7DD3FC]">{tpl.regionLabel}</span>
                </div>
                <div className="text-xs text-[#C4B28F]">{tpl.specialty}</div>
                <div className="text-[11px] font-mono-num text-[#FDE68A]">
                  初始人口 +{tpl.basePop} · 日產糧 +{tpl.baseFoodOutput} · 日稅 +{tpl.baseTaxGold}金
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {onFoundCity && (
                    <button
                      type="button"
                      data-testid={`found-city-btn-${tpl.id}`}
                      onClick={() => onFoundCity(tpl.id)}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer"
                    >
                      築城開拓（木{cWood} 石{cStone} 鐵{cIron} 金{cGold}）
                    </button>
                  )}
                  {onTravelToSite && (
                    <button
                      type="button"
                      onClick={() => onTravelToSite(tpl.x, tpl.y, tpl.name)}
                      className="py-1.5 px-2.5 rounded-lg bg-[#26201D] hover:bg-[#342C27] text-[#D9C7A3] text-xs cursor-pointer"
                    >
                      前往選址
                    </button>
                  )}
                </div>
              </div>
            );
          }

          const hTier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(1, city.commonerHouseLevel))];
          const nextHTier =
            city.commonerHouseLevel < COMMONER_HOUSING_TIERS.length - 1
              ? COMMONER_HOUSING_TIERS[city.commonerHouseLevel + 1]
              : null;

          return (
            <div
              key={city.id}
              data-testid={`founded-city-${city.id}`}
              className="rounded-xl bg-[#16241C] border border-[#52B788]/50 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#FDE047]">🏙️ {city.name} · Lv.{city.level}</span>
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[#14231A] text-[#86EFAC]">
                  防禦 +{city.defenseBonus} · 民心 {city.mood}%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-mono-num bg-[#120E0D] rounded-lg p-2">
                <span>人口 <strong className="text-[#FDE047]">{city.population}</strong></span>
                <span>日糧 <strong className="text-[#86EFAC]">+{city.dailyFoodOutput}</strong></span>
                <span>日稅 <strong className="text-[#7DD3FC]">+{city.dailyTaxGold}金</strong></span>
              </div>
              <div className="text-[11px] text-[#C4B28F]">
                民宅：{hTier.name} × {city.commonerHouseCount} 棟（可住 {city.commonerHouseCount * hTier.capPerUnit} 人）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onUpgradeCity && city.level < 3 && (
                  <button
                    type="button"
                    data-testid={`upgrade-city-btn-${city.id}`}
                    onClick={() => onUpgradeCity(city.id, 'upgrade_city')}
                    className="px-2.5 py-1 rounded-lg bg-[#D99B38] text-[#16110E] text-xs font-bold cursor-pointer"
                  >
                    升級城池 Lv.{city.level + 1}
                  </button>
                )}
                {onUpgradeCity && (
                  <button
                    type="button"
                    onClick={() => onUpgradeCity(city.id, 'build_house')}
                    className="px-2.5 py-1 rounded-lg bg-[#2B4C35] text-[#D1FAE5] text-xs font-semibold cursor-pointer"
                  >
                    增建民宅
                  </button>
                )}
                {onUpgradeCity && nextHTier && (
                  <button
                    type="button"
                    onClick={() => onUpgradeCity(city.id, 'upgrade_house')}
                    className="px-2.5 py-1 rounded-lg bg-[#355E72] text-white text-xs font-semibold cursor-pointer"
                  >
                    升至{nextHTier.name}
                  </button>
                )}
                {onBuildFortress && (
                  <button
                    type="button"
                    onClick={() => onBuildFortress(city.id)}
                    className="px-2.5 py-1 rounded-lg bg-[#7F1D1D] text-[#FECACA] text-xs font-semibold cursor-pointer"
                  >
                    築衛哨堡
                  </button>
                )}
                {onTravelToSite && (
                  <button
                    type="button"
                    data-testid={`travel-city-btn-${city.id}`}
                    onClick={() => onTravelToSite(city.x, city.y + 45, city.name)}
                    className="px-2.5 py-1 rounded-lg bg-[#26201D] text-[#7DD3FC] text-xs font-bold cursor-pointer"
                  >
                    前往視察
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Standalone Military Fortresses */}
      <div className="rounded-xl bg-[#1A1512] border border-[#FCA5A5]/35 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FCA5A5]">🏯 軍事要塞（防禦・駐軍獨立建築）</h3>
            <p className="text-[11px] text-[#C4B28F]">
              不同於民宅，要塞專門提供邊防駐軍與高強度城防（邊防哨堡 → 石砌要塞 → 鎮國大關）。
            </p>
          </div>
          {onBuildFortress && (
            <button
              type="button"
              data-testid="build-fortress-btn"
              onClick={() => onBuildFortress(undefined)}
              className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-[#FEE2E2] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              + 修築邊防哨堡（木{scaleBuildCost(fortBaseTier.costWood, costMult)} 石{scaleBuildCost(fortBaseTier.costStone, costMult)} 鐵{scaleBuildCost(fortBaseTier.costIron, costMult)} 金{scaleBuildCost(fortBaseTier.costGold, costMult)}）
            </button>
          )}
        </div>

        {fortresses.length === 0 ? (
          <div className="text-xs text-[#8A7D6B] py-2">尚未建立獨立軍事要塞。</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {fortresses.map((f) => {
              const tierMeta = FORTRESS_TIERS[Math.min(FORTRESS_TIERS.length - 1, Math.max(0, f.level - 1))];
              const nextTier = f.level < FORTRESS_TIERS.length ? FORTRESS_TIERS[f.level] : null;
              return (
                <div
                  key={f.id}
                  data-testid={`fortress-card-${f.id}`}
                  className="rounded-lg bg-[#120E0D] border border-[#F87171]/35 p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#EFE3C8]">🏯 {f.name} · {tierMeta.name}</span>
                    <span className="font-mono-num text-[#86EFAC]">防禦 +{f.defenseBonus}</span>
                  </div>
                  <div className="text-[11px] font-mono-num text-[#C4B28F]">
                    駐軍 {f.garrison}/{f.garrisonCap} 人 · 座標 ({f.x}, {f.y})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onUpgradeFortress && nextTier && (
                      <button
                        type="button"
                        onClick={() => onUpgradeFortress(f.id, 'upgrade')}
                        className="px-2 py-1 rounded bg-[#D99B38] text-[#16110E] text-[11px] font-bold cursor-pointer"
                      >
                        升為{nextTier.name}
                      </button>
                    )}
                    {onUpgradeFortress && f.garrison < f.garrisonCap && (
                      <button
                        type="button"
                        onClick={() => onUpgradeFortress(f.id, 'reinforce')}
                        className="px-2 py-1 rounded bg-[#7F1D1D] text-[#FECACA] text-[11px] font-semibold cursor-pointer"
                      >
                        增派駐軍 (+2)
                      </button>
                    )}
                    {onTravelToSite && (
                      <button
                        type="button"
                        onClick={() => onTravelToSite(f.x, f.y + 35, f.name)}
                        className="px-2 py-1 rounded bg-[#26201D] text-[#7DD3FC] text-[11px] cursor-pointer"
                      >
                        前往視察
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const FarmingAndLivestockView: React.FC<{
  island: IslandState;
  feudal: FeudalState;
  worksPct: number;
  onManageFarming?: (kind: 'farmland' | 'pig_farm' | 'chicken_farm' | 'cattle_ranch', action: 'build' | 'upgrade' | 'tend') => void;
}> = ({ island, feudal, worksPct, onManageFarming }) => {
  const farming = feudal.farming ?? createInitialFarmingState(island.day);
  const market = island.civilization.talentMarket;
  const agriId = market?.directors?.agriculture;
  const agriTal = agriId ? market?.hired?.find((h) => h.id === agriId) : undefined;
  const agriPct = agriTal ? getDirectorEffectiveBonus(agriTal, 'agriculture') : 0;
  const report = computeDailyFarmingReport(feudal, agriPct);
  const demand = computeDailyGrainDemand(feudal);
  const costMult = getWorksBuildCostMultiplier(feudal, worksPct);

  const cards: Array<{
    kind: 'farmland' | 'pig_farm' | 'chicken_farm' | 'cattle_ranch';
    count: number;
    output: number;
    extra?: string;
  }> = [
    {
      kind: 'farmland',
      count: farming.farmlandCount,
      output: report.farmlandGrain,
      extra: `農田等級 Lv.${farming.farmlandLevel}/3 · 現役農夫 ${report.farmersCount} 人`,
    },
    { kind: 'pig_farm', count: farming.pigFarmCount, output: report.pigGrain },
    { kind: 'chicken_farm', count: farming.chickenFarmCount, output: report.chickenGrain },
    {
      kind: 'cattle_ranch',
      count: farming.cattleRanchCount,
      output: report.cattleGrain,
      extra: `全農田增產 +${farming.cattleRanchCount * 12}%`,
    },
  ];

  return (
    <div className="space-y-3" data-testid="farming-livestock-view">
      {/* Grain Production vs Consumption Overview */}
      <div className="rounded-xl bg-[#14231A] border border-[#52B788]/45 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[#86EFAC]">🌾 農牧莊園 · 糧食與畜牧自給體系</div>
          <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[#163022] text-[#FDE047]">
            司農主管：{agriTal ? `${agriTal.name} (+${agriPct}%)` : '暫缺'}
          </span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center font-mono-num text-xs">
          <div className="rounded-lg bg-[#120E0D] p-2">
            <div className="text-[11px] text-[#C4B28F]">農牧日總產糧</div>
            <div className="font-bold text-[#86EFAC]">+{report.totalDailyGrain} 糧</div>
          </div>
          <div className="rounded-lg bg-[#120E0D] p-2">
            <div className="text-[11px] text-[#C4B28F]">每日總需糧</div>
            <div className="font-bold text-[#FDBA74]">-{demand.totalDemand} 糧</div>
          </div>
          <div className="rounded-lg bg-[#120E0D] p-2">
            <div className="text-[11px] text-[#C4B28F]">其中軍糧消耗</div>
            <div className="font-bold text-[#FCA5A5]">{demand.militaryRationDemand} 糧/日</div>
          </div>
          <div className="rounded-lg bg-[#120E0D] p-2">
            <div className="text-[11px] text-[#C4B28F]">每日淨餘缺</div>
            <div className={`font-bold ${report.totalDailyGrain - demand.totalDemand >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
              {report.totalDailyGrain - demand.totalDemand >= 0
                ? `+${report.totalDailyGrain - demand.totalDemand}`
                : report.totalDailyGrain - demand.totalDemand} 糧
            </div>
          </div>
        </div>
        {(feudal.order.conscriptedFromFarms ?? 0) > 0 && (
          <div className="text-[11px] text-[#FDE68A]">
            ⚔️ 兵農連動：已有 {feudal.order.conscriptedFromFarms} 名農夫被抽調入伍成為守備軍，耕作勞力減少。
          </div>
        )}
      </div>

      {/* 4 Facility Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {cards.map((c) => {
          const meta = FARMING_FACILITY_META[c.kind];
          const cWood = scaleBuildCost(meta.costWood, costMult);
          const cStone = scaleBuildCost(meta.costStone, costMult);
          const cGold = scaleBuildCost(meta.costGold, costMult);

          return (
            <div
              key={c.kind}
              data-testid={`farming-card-${c.kind}`}
              className="rounded-xl bg-[#1A1512] border border-[#D9C7A3]/20 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#EFE3C8]">
                  {meta.icon} {meta.label} × {c.count} 座
                </span>
                <span className="text-xs font-mono-num font-bold text-[#86EFAC]">
                  日產 +{c.output} 糧
                </span>
              </div>
              <div className="text-[11px] text-[#C4B28F]">{meta.desc}</div>
              {c.extra && <div className="text-[11px] text-[#7DD3FC] font-mono-num">{c.extra}</div>}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {onManageFarming && (
                  <button
                    type="button"
                    data-testid={`build-farming-${c.kind}`}
                    onClick={() => onManageFarming(c.kind, 'build')}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#2B4C35] hover:bg-[#366143] text-[#D1FAE5] text-xs font-bold cursor-pointer"
                  >
                    增建 1 座（木{cWood} 石{cStone}{cGold > 0 ? ` 金${cGold}` : ''}）
                  </button>
                )}
                {onManageFarming && c.kind === 'farmland' && farming.farmlandLevel < 3 && (
                  <button
                    type="button"
                    data-testid="upgrade-farmland-btn"
                    onClick={() => onManageFarming('farmland', 'upgrade')}
                    className="py-1.5 px-2.5 rounded-lg bg-[#D99B38] hover:bg-[#E5AA46] text-[#16110E] text-xs font-bold cursor-pointer"
                  >
                    升級農田 Lv.{farming.farmlandLevel + 1}
                  </button>
                )}
                {onManageFarming && c.count > 0 && (
                  <button
                    type="button"
                    data-testid={`tend-farming-${c.kind}`}
                    onClick={() => onManageFarming(c.kind, 'tend')}
                    className="py-1.5 px-2.5 rounded-lg bg-[#164E63] hover:bg-[#1E6680] text-[#E0F2FE] text-xs font-semibold cursor-pointer"
                  >
                    照料 (-15水/+18糧)
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

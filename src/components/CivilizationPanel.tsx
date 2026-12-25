import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { isSlaveryAbolishedEra } from '../shared/feudal';
import {
  analyzeIslandShortages,
  BIOME_DEFINITIONS,
  buildSlaveLogEntry,
  canBuildShip,
  canCraftWithSkills,
  canSelectProfession,
  canUpgradeSlaveToSeniorOverseer,
  checkEraAdvancement,
  computeIslandDefensePower,
  computeIslandEconomyReport,
  computePlayerFleetPower,
  computeSlaveEfficiency,
  CRAFT_ITEM_GUIDES,
  distanceBetween,
  ERA_DEFINITIONS,
  ERA_ORDER,
  getEraIndex,
  getNextSeniorOverseerRequirement,
  isNewPlayerEligibleForOfficer,
  PROFESSION_DEFINITIONS,
  SHIP_DEFINITIONS,
  SLAVE_WORKFLOW_DEFINITIONS,
} from '../shared/rules';
import { computeTalentBonuses } from '../shared/talent';
import type {
  CivilizationTreasury,
  CraftAction,
  IslandState,
  IslandSummary,
  Player,
  ProfessionId,
  SlaveWorkflowId,
} from '../shared/types';

export type CivTab = 'eras' | 'professions' | 'naval' | 'slaves' | 'economy' | 'history';

interface CivilizationPanelProps {
  island: IslandState;
  me: Player;
  initialTab?: CivTab;
  onClose: () => void;
  onContributeEra: (item: keyof CivilizationTreasury, amount: number) => void;
  onAdvanceEra: () => void;
  onSelectProfession: (profession: Exclude<ProfessionId, 'none'>) => void;
  onCraft: (action: CraftAction) => void;
  onBuildShip: (tier: 1 | 2 | 3) => void;
  onToggleSailing: () => void;
  onClaimOutpost: (outpostId: string) => void;
  onSetOutpostTax: (outpostId: string, taxRate: number) => void;
  onDeclareIndependence: (outpostId: string) => void;
  onSuppressColony: (outpostId: string) => void;
  onColonyCounterAttack: (outpostId: string) => void;
  onExpeditionIsland: (targetIslandId: string) => void;
  onBuySlave: () => void;
  onUpgradeSlave: () => void;
  onSetSlaveWorkflow: (workflow: SlaveWorkflowId) => void;
  onAppointOfficer: (playerId: string) => void;
  onRequestAiAdvice: () => void;
}

const TREASURY_ITEMS: Array<{ key: keyof CivilizationTreasury; label: string }> = [
  { key: 'wood', label: '原木' },
  { key: 'stone', label: '石塊' },
  { key: 'iron', label: '鐵礦' },
  { key: 'coal', label: '煤炭' },
  { key: 'gold', label: '金礦' },
  { key: 'food', label: '糧食' },
  { key: 'water', label: '淡水' },
];

const COST_ITEM_LABELS: Record<string, string> = {
  wood: '原木',
  twigs: '樹枝',
  grass: '乾草',
  stone: '石塊',
  flint: '燧石',
  iron: '鐵礦',
  coal: '煤炭',
  gold: '金礦',
  flowers: '花瓣',
  food: '食物',
  water: '淡水',
};

export const CivilizationPanel: React.FC<CivilizationPanelProps> = ({
  island,
  me,
  initialTab = 'eras',
  onClose,
  onContributeEra,
  onAdvanceEra,
  onSelectProfession,
  onCraft,
  onBuildShip,
  onToggleSailing,
  onClaimOutpost,
  onSetOutpostTax,
  onDeclareIndependence,
  onSuppressColony,
  onColonyCounterAttack,
  onExpeditionIsland,
  onBuySlave,
  onUpgradeSlave,
  onSetSlaveWorkflow,
  onAppointOfficer,
  onRequestAiAdvice,
}) => {
  const [tab, setTab] = useState<CivTab>(initialTab);
  const [otherIslands, setOtherIslands] = useState<IslandSummary[]>([]);
  const [loadingIslands, setLoadingIslands] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAdviceText, setAiAdviceText] = useState<string | null>(null);

  const era = island.civilization.era;
  const slaveryAbolished = isSlaveryAbolishedEra(era);

  useEffect(() => {
    setTab(slaveryAbolished && initialTab === 'slaves' ? 'eras' : initialTab);
  }, [initialTab, slaveryAbolished]);

  const eraIdx = getEraIndex(era);
  const eraMeta = ERA_DEFINITIONS[era];
  const advStatus = checkEraAdvancement(island);
  const profCheck = canSelectProfession(era, me.role);
  const civ = island.civilization;
  const talentBonuses = computeTalentBonuses(civ.talentMarket);
  const myFleetPower = computePlayerFleetPower(me, era, talentBonuses.navalPct);
  const myIslandDefense = computeIslandDefensePower(island);
  const players = Object.values(island.players);
  const hasOfficer = Boolean(civ.officerId);
  const isLord = !civ.lordId || civ.lordId === me.id;
  const isOfficer = civ.officerId === me.id;
  const activeEff = computeSlaveEfficiency(
    civ.slaves ?? 0,
    civ.activeSlaveTask,
    island.environment.season,
    hasOfficer,
    civ.seniorOverseers ?? 0,
    civ.aiFocusResource ?? 'all',
    talentBonuses
  );
  const seniorReq = getNextSeniorOverseerRequirement(civ.seniorOverseers ?? 0);
  const upgradeCheck = canUpgradeSlaveToSeniorOverseer({
    slaves: civ.slaves ?? 0,
    seniorOverseers: civ.seniorOverseers ?? 0,
    slaveTasksCompleted: civ.slaveTasksCompleted ?? 0,
    knowledgePoints: civ.knowledgePoints ?? 0,
  });
  const shortageAnalysis = analyzeIslandShortages(island);
  const economyReport = computeIslandEconomyReport(island);
  const safeHistoryLogs = Array.isArray(civ.historyLogs) && civ.historyLogs.length > 0
    ? Array.from(
        civ.historyLogs.reduce((map, entry) => {
          map.set(entry.day, entry);
          return map;
        }, new Map<number, (typeof civ.historyLogs)[number]>()).values()
      ).sort((a, b) => a.day - b.day)
    : [];

  const handleTriggerAiAdvisor = async () => {
    setAiLoading(true);
    setAiError(null);
    onRequestAiAdvice();
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ islandId: island.id }),
      });
      const data = (await res.json()) as { advice?: string; error?: string };
      if (!res.ok) {
        setAiError(data.error || 'AI 服務請求失敗，請檢查金鑰設定');
      } else if (data.advice) {
        setAiAdviceText(data.advice);
      }
    } catch {
      setAiError('無法連線至 AI 戰略顧問端點');
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== 'naval') return;
    let active = true;
    const loadIslands = async () => {
      setLoadingIslands(true);
      try {
        const res = await fetch('/api/islands');
        if (res.ok && active) {
          const data = (await res.json()) as { islands: IslandSummary[] };
          setOtherIslands(data.islands.filter((item) => item.id !== island.id));
        }
      } catch {
        // ignore transient error
      } finally {
        if (active) setLoadingIslands(false);
      }
    };
    loadIslands();
    const timer = window.setInterval(loadIslands, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tab, island.id]);

  return (
    <aside
      aria-label="人類文明與航海征服"
      data-testid="civilization-panel"
      className="fixed top-4 right-4 bottom-4 z-30 w-[min(470px,calc(100vw-2rem))] hud-surface-warm rounded-2xl flex flex-col overflow-hidden pointer-events-auto"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#D9C7A3]/20">
        <div>
          <h2 className="font-display text-lg font-bold text-[#EFE3C8]">人類文明 · 歷史與遠征</h2>
          <p className="text-xs text-[#F6C445] font-mono-num">
            {eraMeta.name}（{eraMeta.periodLabel}）
            {island.civilization.overlordIslandName
              ? ` · 藩屬於 ${island.civilization.overlordIslandName}`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉文明面板"
          className="px-3 py-1.5 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/25 text-xs text-[#D9C7A3] cursor-pointer whitespace-nowrap"
        >
          關閉
        </button>
      </div>

      <div className="flex items-center gap-1 px-3 pt-2.5 pb-2 border-b border-[#D9C7A3]/15 shrink-0 overflow-x-auto">
        {(
          [
            ['eras', '時代進程'],
            ['professions', '社會分工'],
            ['naval', '造船遠征'],
            ...(slaveryAbolished ? [] : [['slaves', '奴隸所'] as const]),
            ['economy', '經濟'],
            ['history', '戰績圖表'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`civ-tab-${id}`}
            onClick={() => setTab(id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              tab === id
                ? 'bg-[#D99B38] text-[#16110E]'
                : 'bg-[#171311] text-[#C4B28F] hover:text-[#EFE3C8]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
        {tab === 'eras' && (
          <>
            {/* Current Era Progress & Core Goals Card */}
            <section className="rounded-xl bg-[#120E0D] border border-[#F6C445]/35 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-[#D99B38] font-semibold">當前文明發展階段</div>
                  <h3 className="text-base font-display font-bold text-[#EFE3C8]">{eraMeta.name}</h3>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-lg bg-[#3B2A14] text-[#F6C445] font-mono-num font-bold">
                  {eraMeta.periodLabel}
                </span>
              </div>

              <div className="space-y-1">
                <div className="text-xs text-[#C4B28F]">核心發展目標與說明：</div>
                <p className="text-xs text-[#EFE3C8] leading-relaxed bg-[#1A1512] rounded-lg p-2.5 border border-[#D9C7A3]/15">
                  {eraMeta.description}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="text-[#C4B28F]">時代發展點數進度</span>
                  <span className="text-[#F6C445] font-bold">
                    {Math.floor(island.civilization.eraProgress)} / {eraMeta.requiredProgress} (
                    {Math.min(100, Math.round((island.civilization.eraProgress / eraMeta.requiredProgress) * 100))}
                    %)
                  </span>
                </div>
                <div className="w-full h-3 bg-[#1A1512] rounded-full overflow-hidden p-0.5 border border-[#D9C7A3]/20">
                  <div
                    className="h-full bg-gradient-to-r from-[#D99B38] to-[#F6C445] rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(4, Math.round((island.civilization.eraProgress / eraMeta.requiredProgress) * 100)))}%`,
                    }}
                  />
                </div>
              </div>
            </section>

            {/* 6-Era Human History Timeline */}
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#D99B38]">人類文明發展史（原始 → 現代）</div>
              <div className="grid grid-cols-3 gap-1.5">
                {ERA_ORDER.map((id, i) => {
                  const meta = ERA_DEFINITIONS[id];
                  const isCurrent = id === era;
                  const isPast = i < eraIdx;
                  return (
                    <div
                      key={id}
                      className={`rounded-lg px-2 py-1.5 border text-[11px] leading-tight ${
                        isCurrent
                          ? 'bg-[#3B2A14] border-[#F6C445] text-[#FDE047] font-bold'
                          : isPast
                            ? 'bg-[#1D3225] border-[#52B788]/45 text-[#86EFAC]'
                            : 'bg-[#181412] border-[#D9C7A3]/15 text-[#8A7D68]'
                      }`}
                    >
                      <div>
                        {i + 1}. {meta.name}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-num pt-1">
                <span className="px-2 py-0.5 rounded bg-[#241D1A] text-[#F6C445]">
                  時代戰力 +{eraMeta.combatBonus}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#241D1A] text-[#86EFAC]">
                  採集產量 +{eraMeta.gatherBonus}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#241D1A] text-[#BAE6FD]">
                  勝利遠征 {island.civilization.warsWon} 次
                </span>
              </div>
            </section>

            {/* Real Advancement Prerequisites Checklist */}
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#F6C445]">
                  {advStatus.nextEraName
                    ? `晉級「${advStatus.nextEraName}」必備歷史條件`
                    : '已到達現代資訊文明巔峰'}
                </h3>
                <span className="text-[11px] font-mono-num text-[#C4B28F]">
                  {advStatus.checks.filter((c) => c.met).length}/{advStatus.checks.length} 完成
                </span>
              </div>

              <ul className="space-y-1 text-xs">
                {advStatus.checks.map((chk) => (
                  <li
                    key={chk.key}
                    className={chk.met ? 'text-[#86EFAC]' : 'text-[#C4B28F]'}
                  >
                    {chk.met ? '✓' : '○'} {chk.label}
                  </li>
                ))}
              </ul>

              {advStatus.nextEra && (
                <button
                  type="button"
                  disabled={!advStatus.canAdvance}
                  onClick={onAdvanceEra}
                  className="w-full py-2 px-3 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#FFF8EB] font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
                >
                  {advStatus.canAdvance
                    ? `條件齊備！帶領部落邁入「${advStatus.nextEraName}」`
                    : `尚未滿足全部條件（請推進建設、技能或奉獻國庫）`}
                </button>
              )}
            </section>

            {/* Tribal Treasury Contribution */}
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#D99B38]">部落國庫儲備（奉獻推動歷史）</h3>
                <span className="text-[11px] text-[#C4B28F]">每次奉獻 +4 文明積累/份</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {TREASURY_ITEMS.map(({ key, label }) => {
                  const inBag = me.inventory[key] ?? 0;
                  const inTreasury = island.civilization.treasury[key] ?? 0;
                  return (
                    <div
                      key={key}
                      className="rounded-lg bg-[#1A1512] border border-[#D9C7A3]/15 px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="text-xs">
                        <div className="font-semibold text-[#EFE3C8]">{label}</div>
                        <div className="font-mono-num text-[11px] text-[#C4B28F]">
                          國庫 {inTreasury} · 背包 {inBag}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={inBag <= 0}
                        onClick={() => onContributeEra(key, Math.min(inBag, 4))}
                        className="px-2 py-1 rounded bg-[#D9822B] hover:bg-[#EA933A] disabled:bg-[#251E1B] disabled:text-stone-500 text-[#16110E] font-bold text-[11px] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        奉獻
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'professions' && (
          <>
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#F6C445]">社會分工職業系統（封建社會解鎖）</h3>
                <span className="text-xs font-mono-num text-[#86EFAC]">
                  目前：{me.profession === 'none' ? '無分工（自由民）' : PROFESSION_DEFINITIONS[me.profession].name}
                </span>
              </div>
              {!profCheck.ok ? (
                <p className="text-xs text-[#FCA5A5] bg-[#3B171D]/80 border border-[#F87171]/35 rounded-lg p-2.5 leading-relaxed">
                  🔒 {profCheck.reason}
                </p>
              ) : (
                <p className="text-xs text-[#C4B28F] leading-relaxed">
                  進入封建社會後，成年島民可依專長選擇分工：農民負責糧食與草木豐收、士兵提升血量與海陸戰力、工匠專精採鐵煤與建築造船、學者推動時代躍進、水手加速遠洋航行與攻島！
                </p>
              )}
            </section>

            <section className="space-y-2.5">
              {Object.values(PROFESSION_DEFINITIONS).map((prof) => {
                const isMine = me.profession === prof.id;
                const count = players.filter((p) => p.profession === prof.id).length;
                return (
                  <div
                    key={prof.id}
                    className={`rounded-xl bg-[#120E0D] border p-3.5 space-y-2 ${
                      isMine ? 'border-[#F6C445]' : 'border-[#D9C7A3]/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold text-[#16110E]"
                          style={{ backgroundColor: prof.color }}
                        >
                          {prof.badge}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-[#EFE3C8]">{prof.name}</div>
                          <div className="text-[11px] font-mono-num text-[#C4B28F]">
                            部落任職人數：{count} 人
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!profCheck.ok || isMine}
                        onClick={() => onSelectProfession(prof.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#16110E] text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {isMine ? '已就職 ✓' : '選擇此分工'}
                      </button>
                    </div>
                    <p className="text-xs text-[#C4B28F] leading-relaxed">{prof.summary}</p>
                  </div>
                );
              })}
            </section>
          </>
        )}

        {tab === 'naval' && (
          <>
            {/* Fleet & Shipyard Summary */}
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-[#38BDF8]">造船塢與艦隊總覽</h3>
                  <div className="text-xs text-[#C4B28F] font-mono-num mt-0.5">
                    造船塢 Lv.{island.structures.shipyardLevel}/3 · 個人戰艦：
                    {me.shipTier > 0 ? SHIP_DEFINITIONS[me.shipTier as 1 | 2 | 3].name : '未建造'}
                  </div>
                </div>
                <div className="text-right font-mono-num text-xs">
                  <div className="text-[#F6C445] font-bold">個人遠征戰力：{myFleetPower}</div>
                  <div className="text-[#86EFAC]">本島海防：{myIslandDefense}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {island.structures.shipyardLevel < 3 && (
                  <button
                    type="button"
                    onClick={() => onCraft('shipyard')}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      canCraftWithSkills(me.skills, 'shipyard').ok
                        ? 'bg-[#1B3342] hover:bg-[#244559] border-[#38BDF8]/50 text-[#BAE6FD]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                  >
                    升級海岸造船塢 Lv.{island.structures.shipyardLevel + 1} (12木6石4鐵)
                  </button>
                )}

                <button
                  type="button"
                  disabled={me.shipTier < 1}
                  onClick={onToggleSailing}
                  className="px-3 py-1.5 rounded-lg bg-[#D9822B] hover:bg-[#EA933A] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#16110E] font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
                >
                  {me.isSailing ? '⚓ 靠岸登陸 [B]' : '⛵ 登船出海航行 [B]'}
                </button>
              </div>
            </section>

            {/* 3 Ship Construction Cards */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-[#D99B38]">遠洋艦船建造（木帆船 → 鐵甲艦 → 驅逐艦）</h3>
              {([1, 2, 3] as const).map((tier) => {
                const spec = SHIP_DEFINITIONS[tier];
                const check = canBuildShip(era, island.structures.shipyardLevel, me.shipTier, tier);
                const owned = me.shipTier >= tier;
                const costText = Object.entries(spec.cost)
                  .map(([k, v]) => `${COST_ITEM_LABELS[k] ?? k}${v}`)
                  .join(' · ');

                return (
                  <div
                    key={tier}
                    className={`rounded-xl bg-[#120E0D] border p-3 space-y-1.5 ${
                      me.shipTier === tier ? 'border-[#38BDF8]' : 'border-[#D9C7A3]/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#EFE3C8]">{spec.name}</div>
                        <div className="text-[11px] font-mono-num text-[#C4B28F]">
                          航速 {spec.speed} · 戰力 +{spec.fleetPower} · 材料：{costText}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!check.ok}
                        title={check.reason}
                        onClick={() => onBuildShip(tier)}
                        className="px-3 py-1.5 rounded-lg bg-[#355E72] hover:bg-[#41728A] disabled:bg-[#231D1A] disabled:text-stone-500 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {owned ? '已配備 ✓' : '建造下水'}
                      </button>
                    </div>
                    <p className="text-xs text-[#A89B86]">{spec.description}</p>
                    {!owned && !check.ok && (
                      <p className="text-[11px] text-[#FCA5A5]">{check.reason}</p>
                    )}
                  </div>
                );
              })}
            </section>

            {/* 3 Uninhabited Satellite Islands (冇人島) */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-[#86EFAC]">海域無人島拓殖與佔領（航行登陸、重稅獨立與鎮壓）</h3>
              {island.outposts.map((op) => {
                const ownedByUs = op.ownerIslandId === island.id;
                const isInd = op.isIndependent;
                const dist = Math.round(distanceBetween(me.x, me.y, op.x, op.y));
                const biomeName = BIOME_DEFINITIONS[op.biome].name;
                const nearOutpost = dist <= 220;

                return (
                  <div
                    key={op.id}
                    className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#EFE3C8] truncate flex items-center gap-1.5 flex-wrap">
                          <span>{op.name}</span>
                          {ownedByUs && <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#1D3225] text-[#86EFAC]">🚩 宗主佔領中</span>}
                          {isInd && <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#450A0A] text-[#FCA5A5]">🔥 已獨立建國</span>}
                        </div>
                        <div className="text-[11px] font-mono-num text-[#C4B28F] mt-0.5">
                          {biomeName} · 守軍 {op.guardStrength} · 距離 {dist}m
                          {ownedByUs && !isInd && ` · 忠誠 ${op.loyalty}% · 稅率 ${op.taxRate}x`}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!ownedByUs && !isInd && (
                          <button
                            type="button"
                            disabled={me.shipTier < 1 || eraIdx < getEraIndex('feudal')}
                            onClick={() => onClaimOutpost(op.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#2B4C35] hover:bg-[#345C3F] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#D1FAE5] text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            跨海攻佔
                          </button>
                        )}
                        {ownedByUs && !isInd && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSetOutpostTax(op.id, op.taxRate === 1.5 ? 1.0 : 1.5)}
                              className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                op.taxRate === 1.5 ? 'bg-[#9E3E33] text-white' : 'bg-[#251E1B] text-[#D9C7A3]'
                              }`}
                            >
                              {op.taxRate === 1.5 ? '重稅 1.5x (點擊降稅)' : '正常 1.0x (點擊重稅)'}
                            </button>
                            {nearOutpost && (
                              <button
                                type="button"
                                onClick={() => onDeclareIndependence(op.id)}
                                className="px-2.5 py-1 rounded-lg bg-[#7C2D12] hover:bg-[#9A3412] text-[#FED7AA] text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                宣告獨立
                              </button>
                            )}
                          </>
                        )}
                        {isInd && (
                          <>
                            <button
                              type="button"
                              disabled={me.shipTier < 1}
                              onClick={() => onSuppressColony(op.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] disabled:bg-[#231D1A] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              出兵鎮壓
                            </button>
                            {nearOutpost && (
                              <button
                                type="button"
                                onClick={() => onColonyCounterAttack(op.id)}
                                className="px-2.5 py-1 rounded-lg bg-[#355E72] hover:bg-[#41728A] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                反攻主島
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Other Players' Islands (別人的島) */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-[#FCA5A5]">他國玩家島嶼遠征（攻佔別人的島）</h3>
              {loadingIslands && otherIslands.length === 0 ? (
                <p className="text-xs text-[#C4B28F]">正在偵察相鄰海域島嶼…</p>
              ) : otherIslands.length === 0 ? (
                <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/15 p-3 text-xs text-[#C4B28F] leading-relaxed">
                  目前伺服器還沒有其他頻道島嶼上線。你或朋友可在首頁輸入不同「島嶼頻道名稱」（例如 <span className="font-mono-num text-[#F6C445]">sparta</span>）開立另一座島後，就能在此發動跨島海戰互相攻佔！
                </div>
              ) : (
                otherIslands.map((other) => {
                  const isVassal = other.overlordIslandId === island.id;
                  return (
                    <div
                      key={other.id}
                      className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#EFE3C8] truncate">
                          {other.name}（{ERA_DEFINITIONS[other.era]?.name ?? other.era}）
                        </div>
                        <div className="text-[11px] font-mono-num text-[#C4B28F]">
                          在線 {other.population} 人 · 海防戰力 {other.defensePower}
                          {other.overlordIslandName ? ` · 宗主：${other.overlordIslandName}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isVassal || me.shipTier < 1 || eraIdx < getEraIndex('feudal')}
                        onClick={() => onExpeditionIsland(other.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#9E3E33] hover:bg-[#B84B3C] disabled:bg-[#231D1A] disabled:text-stone-500 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        {isVassal ? '已臣服 ✓' : '艦隊攻佔'}
                      </button>
                    </div>
                  );
                })
              )}
            </section>
          </>
        )}

        {tab === 'slaves' && !slaveryAbolished && (
          <>
            {/* Slave Camp Overview & Purchase */}
            <section
              data-testid="slave-camp-section"
              className="rounded-xl bg-[#120E0D] border border-[#F6C445]/35 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-[#D99B38] font-semibold">
                    島嶼勞動力調度中心 · 島主：{civ.lordName ?? me.name}
                  </div>
                  <h3 className="text-base font-display font-bold text-[#EFE3C8]">
                    奴隸所（現有 {civ.slaves} 名奴隸）
                  </h3>
                  <div className="text-[11px] font-mono-num mt-0.5 text-[#86EFAC]">
                    {island.structures.slaveCampBuilt
                      ? '本島建築：奴隸所已建成 ✓（每島限建 1 座）'
                      : '本島建築：尚未建造奴隸所（每島限建 1 座）'}
                  </div>
                </div>
                {island.structures.slaveCampBuilt ? (
                  <button
                    type="button"
                    disabled={!isLord && !isOfficer}
                    onClick={onBuySlave}
                    data-testid="buy-slave-btn"
                    className="px-3 py-2 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#16110E] text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    + 買入奴隸
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCraft('slave_camp')}
                    data-testid="build-slave-camp-btn"
                    className="px-3 py-2 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    🔨 建造奴隸所 (8木6石)
                  </button>
                )}
              </div>
              {!island.structures.slaveCampBuilt && (
                <div className="rounded-lg bg-[#231A10] border border-[#D99B38]/45 px-3 py-2 text-xs text-[#FDE047] leading-relaxed">
                  每座島嶼限建 1 座「奴隸所」。請先點擊上方「建造奴隸所 (8木6石)」或在下方「科學 / 營地」建成，即可開始買入奴隸並啟動自動化監督！
                </div>
              )}
              <p className="text-xs text-[#C4B28F] leading-relaxed">
                建成奴隸所後，消耗「國庫或背包：5 金礦 / 8 糧食 / 6 原木+2 食物」購買奴隸，讓他們依自動化工作流全天候採集、修繕或儲存物資。
              </p>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono-num">
                <span className="px-2 py-1 rounded bg-[#1A1512] border border-[#D9C7A3]/15 text-[#F6C445]">
                  當前效率倍率：{activeEff.efficiencyScore}%
                </span>
                <span className="px-2 py-1 rounded bg-[#1A1512] border border-[#D9C7A3]/15 text-[#7DD3FC]">
                  知識點數：{civ.knowledgePoints} 點
                </span>
                <span className="px-2 py-1 rounded bg-[#1A1512] border border-[#D9C7A3]/15 text-[#86EFAC]">
                  {hasOfficer ? `官員「${civ.officerName}」監督中 (+25%)` : '尚未任命官員 (+0%)'}
                </span>
              </div>
            </section>

            {/* Senior Overseer Upgrade (知識點數晉升高級督導) */}
            <section
              data-testid="senior-overseer-section"
              className="rounded-xl bg-[#120E0D] border border-[#38BDF8]/35 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#7DD3FC]">
                    👑 高級督導晉升（知識點數：{civ.knowledgePoints}）
                  </h3>
                  <div className="text-[11px] text-[#C4B28F] font-mono-num mt-0.5">
                    現有高級督導 {civ.seniorOverseers} 名 · 自動統領基礎奴隸 {activeEff.managedBaseSlaves} /{' '}
                    {activeEff.seniorCapacity} 名
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="upgrade-slave-btn"
                  disabled={(!isLord && !isOfficer) || !upgradeCheck.ok}
                  onClick={onUpgradeSlave}
                  className="px-3 py-1.5 rounded-lg bg-[#355E72] hover:bg-[#41728A] disabled:bg-[#231D1A] disabled:text-stone-500 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  晉升高級督導
                </button>
              </div>
              <p className="text-[11px] text-[#A89B86] leading-relaxed">
                每名「高級督導」可自動統領 4 名基礎奴隸（大幅提升自動化產出並釋放島主操作時間）。奴隸完成任務、建造或技能升級皆可獲得知識點數。
              </p>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-num">
                <div className="rounded-lg bg-[#1A1512] border border-[#D9C7A3]/15 px-2.5 py-1.5">
                  <div className="text-[#C4B28F]">已完成奴隸任務</div>
                  <div
                    className={
                      civ.slaveTasksCompleted >= seniorReq.requiredTasks
                        ? 'text-[#86EFAC] font-bold'
                        : 'text-[#F6C445] font-bold'
                    }
                  >
                    已完成 {civ.slaveTasksCompleted.toLocaleString()} 次
                    <span className="block text-[10px] font-normal text-[#C4B28F]">
                      晉升門檻 {seniorReq.requiredTasks} 次{civ.slaveTasksCompleted >= seniorReq.requiredTasks ? '・已達標' : ''}
                    </span>
                  </div>
                </div>
                <div className="rounded-lg bg-[#1A1512] border border-[#D9C7A3]/15 px-2.5 py-1.5">
                  <div className="text-[#C4B28F]">晉升需知識點數</div>
                  <div
                    className={
                      civ.knowledgePoints >= seniorReq.requiredKnowledge
                        ? 'text-[#86EFAC] font-bold'
                        : 'text-[#FCA5A5] font-bold'
                    }
                  >
                    {civ.knowledgePoints} / {seniorReq.requiredKnowledge} 點
                  </div>
                </div>
              </div>
              {!upgradeCheck.ok && upgradeCheck.reason && (
                <div className="text-[11px] text-[#FDBA74]">{upgradeCheck.reason}</div>
              )}
            </section>

            {/* Automation Task Manager */}
            <section
              data-testid="automation-task-manager"
              className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#F6C445]">自動化任務管理器（優先工作流）</h3>
                  <span className="text-[11px] text-[#86EFAC] font-mono-num">
                    目前：{SLAVE_WORKFLOW_DEFINITIONS[civ.activeSlaveTask].name}
                  </span>
                </div>
                <p className="text-[11px] text-[#C4B28F] leading-snug">
                  每 10 秒結算一次，總產出<strong className="text-[#EFE3C8]">一半入在線玩家背包、一半入部落國庫</strong>。切換不同工作流會只產出對應資源：
                </p>
                {activeEff.talentBonusNote && (
                  <p
                    data-testid="civ-talent-bonus-note"
                    className="text-[11px] text-[#86EFAC] bg-[#16291D] border border-[#52B788]/40 rounded-lg px-2 py-1 mt-1"
                  >
                    🧑‍💼 部門主管額外加成（疊加於官員與督導之上）：{activeEff.talentBonusNote}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                {(['gathering', 'repair', 'storage'] as const).map((wfId) => {
                  const meta = SLAVE_WORKFLOW_DEFINITIONS[wfId];
                  const isActive = civ.activeSlaveTask === wfId;
                  const wfEff = computeSlaveEfficiency(
                    Math.max(1, civ.slaves),
                    wfId,
                    island.environment.season,
                    hasOfficer,
                    civ.seniorOverseers,
                    wfId === civ.activeSlaveTask ? (civ.aiFocusResource ?? 'all') : 'all',
                    talentBonuses
                  );
                  return (
                    <div
                      key={wfId}
                      className={`rounded-xl p-3 border space-y-1.5 ${
                        isActive
                          ? 'bg-[#1D1813] border-[#F6C445]'
                          : 'bg-[#171311] border-[#D9C7A3]/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#EFE3C8] flex items-center gap-1.5">
                            <span style={{ color: meta.accentColor }}>●</span>
                            <span>{meta.name}</span>
                          </div>
                          <div className="text-[11px] font-mono-num text-[#86EFAC]">
                            {civ.slaves > 0 ? '實時產出：' : '預估 1 奴隸產出：'}
                            {wfEff.headline}
                          </div>
                          <div className="text-[10px] text-[#A89B86] mt-0.5 leading-snug">
                            {meta.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isActive || (!isLord && !isOfficer)}
                          onClick={() => onSetSlaveWorkflow(wfId)}
                          data-testid={`workflow-btn-${wfId}`}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-[#2B4C35] text-[#86EFAC] cursor-default'
                              : 'bg-[#355E72] hover:bg-[#41728A] disabled:bg-[#231D1A] disabled:text-stone-500 text-white'
                          }`}
                        >
                          {isActive ? '執行中 ✓' : '設為優先'}
                        </button>
                      </div>
                      <p className="text-xs text-[#A89B86]">{meta.description}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* AI Strategic Prompt & Efficiency Window */}
            <section
              data-testid="ai-advisor-panel"
              className="rounded-xl bg-[#11161B] border border-[#38BDF8]/40 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#7DD3FC]">🤖 AI 奴隸督導提示與效率分析</h3>
                <button
                  type="button"
                  onClick={handleTriggerAiAdvisor}
                  disabled={aiLoading}
                  className="px-2.5 py-1 rounded-lg bg-[#1B3342] hover:bg-[#244559] border border-[#38BDF8]/50 text-[#BAE6FD] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {aiLoading ? 'AI 分析中…' : '請求 AI 即時分析'}
                </button>
              </div>

              <div className="rounded-lg bg-[#0D1116] border border-[#D9C7A3]/15 p-2.5 space-y-1">
                <div className="text-[11px] text-[#86EFAC] font-mono-num">
                  當前工作流效率：{activeEff.headline}（總倍率 {activeEff.efficiencyScore}%）
                </div>
                {civ.aiFocusResource && civ.aiFocusResource !== 'all' && (
                  <div className="text-[11px] text-[#7DD3FC] font-semibold">
                    📌 事務執行官 @AI 專項指令中：{civ.aiFocusResource === 'food' ? '全力採果覓食' : civ.aiFocusResource === 'wood' ? '優先伐木' : civ.aiFocusResource === 'stone' ? '優先採石' : civ.aiFocusResource === 'water' ? '優先集水' : '優先採鐵'}
                  </div>
                )}
                {aiError ? (
                  <p className="text-xs text-[#FCA5A5] leading-relaxed">{aiError}</p>
                ) : (
                  <p className="text-xs text-[#EFE3C8] leading-relaxed">
                    {aiAdviceText || civ.aiAdvisorNote}
                  </p>
                )}
                <div className="text-[10px] text-[#94A3B8] pt-0.5">
                  💬 展開左下對話框輸入「@AI 命令所有奴隸去採果」或「@AI 建造木屋」，即可直接以自然語言指揮執行官。
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {shortageAnalysis.shortages.map((item) => (
                  <span
                    key={item.key}
                    className="px-2 py-0.5 rounded bg-[#2B2012] border border-[#D99B38]/35 text-[11px] font-mono-num text-[#FDE047]"
                  >
                    短缺 {item.label}: {item.current}/{item.target}
                  </span>
                ))}
                {shortageAnalysis.missingStructures.slice(0, 2).map((m) => (
                  <span
                    key={m.action}
                    className="px-2 py-0.5 rounded bg-[#1B2B23] border border-[#52B788]/35 text-[11px] text-[#86EFAC]"
                  >
                    待建：{m.label}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {shortageAnalysis.recommendedWorkflow !== civ.activeSlaveTask && (
                  <button
                    type="button"
                    onClick={() => onSetSlaveWorkflow(shortageAnalysis.recommendedWorkflow)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] text-xs font-bold cursor-pointer"
                  >
                    採用建議：{SLAVE_WORKFLOW_DEFINITIONS[shortageAnalysis.recommendedWorkflow].name}
                  </button>
                )}
                {shortageAnalysis.recommendedCraft && (
                  <button
                    type="button"
                    onClick={() => onCraft(shortageAnalysis.recommendedCraft as CraftAction)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/25 text-[#EFE3C8] text-xs font-semibold cursor-pointer"
                  >
                    嘗試建造：{CRAFT_ITEM_GUIDES[shortageAnalysis.recommendedCraft]?.name}
                  </button>
                )}
              </div>
            </section>

            {/* Slave Work & Anomaly Log Panel (奴隸日誌) */}
            <section
              data-testid="slave-log-panel"
              className="rounded-xl bg-[#120E0D] border border-[#D99B38]/35 p-3.5 space-y-2.5"
            >
              {(() => {
                const logs = [...(civ.slaveLogs ?? [])].reverse();
                const stallCount = logs.filter((l) => l.status === 'stall').length;
                const liveCheck = buildSlaveLogEntry(island, activeEff);
                const efficiencyTip =
                  civ.slaves > 0 && liveCheck.status !== 'stall'
                    ? activeEff.seniorOverseers > 0 && activeEff.slaves - activeEff.seniorOverseers > activeEff.seniorCapacity
                      ? `超額提示：${activeEff.slaves - activeEff.seniorOverseers} 名基礎奴隸超出高級督導上限 (${activeEff.seniorCapacity} 名)，部分效率未滿載`
                      : activeEff.slaves >= 3 && activeEff.seniorOverseers === 0 && !civ.officerId
                        ? '尚未任命官員或晉升高級督導，提升管理層級可額外增加產出（不影響正常入庫）。'
                        : activeEff.seasonMultiplier < 1
                          ? `目前季節倍率 ×${activeEff.seasonMultiplier}，採集速度略為放緩。`
                          : null
                    : null;
                const rollingTotals = (civ.slaveLogs ?? []).reduce(
                  (acc, entry) => ({
                    wood: acc.wood + (entry.gains.wood ?? 0),
                    stone: acc.stone + (entry.gains.stone ?? 0),
                    food: acc.food + (entry.gains.food ?? 0),
                    water: acc.water + (entry.gains.water ?? 0),
                    iron: acc.iron + (entry.gains.iron ?? 0),
                  }),
                  { wood: 0, stone: 0, food: 0, water: 0, iron: 0 }
                );
                const totals = civ.slaveLifetimeTotals
                  ? {
                      wood: Math.max(civ.slaveLifetimeTotals.wood, rollingTotals.wood),
                      stone: Math.max(civ.slaveLifetimeTotals.stone, rollingTotals.stone),
                      food: Math.max(civ.slaveLifetimeTotals.food, rollingTotals.food),
                      water: Math.max(civ.slaveLifetimeTotals.water, rollingTotals.water),
                      iron: Math.max(civ.slaveLifetimeTotals.iron, rollingTotals.iron),
                    }
                  : rollingTotals;
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-[#F6C445]">
                          📜 奴隸日誌（採集行為・資源清單・異常停滯追蹤）
                        </h3>
                        <p className="text-[11px] text-[#A89B86] mt-0.5">
                          每 10 秒自動結算並同步上繳至島嶼國庫與在線求生者背包，異常空轉時將即時告警。
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono-num">
                        <span className="px-2 py-0.5 rounded bg-[#1A1512] border border-[#D9C7A3]/20 text-[#EFE3C8]">
                          紀錄 {logs.length} 筆
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            stallCount > 0
                              ? 'bg-[#450A0A]/80 border-[#EF4444]/45 text-[#FCA5A5]'
                              : 'bg-[#12261C] border-[#52B788]/40 text-[#86EFAC]'
                          }`}
                        >
                          異常 {stallCount} 次
                        </span>
                      </div>
                    </div>

                    {/* Cumulative Harvest List */}
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-num">
                      <span className="px-2 py-0.5 rounded bg-[#1A1512] border border-[#D9C7A3]/15 text-[#D9C7A3]">
                        累計收穫：
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#1B2219] text-[#A3E635]">木 +{totals.wood}</span>
                      <span className="px-2 py-0.5 rounded bg-[#1E1E1D] text-[#CBD5E1]">石 +{totals.stone}</span>
                      <span className="px-2 py-0.5 rounded bg-[#291B14] text-[#FDBA74]">糧 +{totals.food}</span>
                      <span className="px-2 py-0.5 rounded bg-[#12232B] text-[#7DD3FC]">水 +{totals.water}</span>
                      <span className="px-2 py-0.5 rounded bg-[#231C26] text-[#E2E8F0]">鐵 +{totals.iron}</span>
                    </div>

                    {/* Current Status / Stall Anomaly Banner */}
                    {liveCheck.status === 'stall' && liveCheck.stallReason ? (
                      <div
                        data-testid="slave-stall-alert"
                        className="rounded-lg bg-[#3B1618] border border-[#F87171]/50 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="text-[#FECACA] leading-snug">
                          <span className="font-bold text-[#FCA5A5]">⚠️ 異常停滯警示：</span>
                          {liveCheck.stallReason}
                        </div>
                        {civ.slaves > 0 &&
                          civ.activeSlaveTask === 'repair' &&
                          (isLord || isOfficer) && (
                            <button
                              type="button"
                              onClick={() => onSetSlaveWorkflow('gathering')}
                              className="shrink-0 px-2.5 py-1 rounded bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] text-[11px] font-bold cursor-pointer"
                            >
                              改為採集物資
                            </button>
                          )}
                      </div>
                    ) : efficiencyTip ? (
                      <div
                        data-testid="slave-efficiency-tip"
                        className="rounded-lg bg-[#17222B] border border-[#38BDF8]/35 px-3 py-2 text-xs text-[#BAE6FD] leading-snug"
                      >
                        <span className="font-bold text-[#7DD3FC]">💡 效率建議：</span>
                        {efficiencyTip}
                      </div>
                    ) : null}

                    {/* Chronological Log Feed */}
                    {logs.length === 0 ? (
                      <div className="rounded-lg bg-[#171311] border border-[#D9C7A3]/15 px-3 py-2.5 text-xs text-[#A89B86]">
                        尚無出勤紀錄。建成「奴隸所」並買入奴隸後，每 10 秒將在此記錄採集行動、獲得資源清單與異常停滯狀態。
                      </div>
                    ) : (
                      <div className="max-h-52 overflow-y-auto custom-scroll space-y-1.5 pr-1">
                        {logs.map((entry) => {
                          const timeStr = new Date(entry.timestamp).toLocaleTimeString('zh-TW', {
                            hour12: false,
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          });
                          const badgeClass =
                            entry.status === 'stall'
                              ? 'bg-[#450A0A] text-[#FCA5A5] border-[#F87171]/40'
                              : entry.status === 'repair'
                                ? 'bg-[#3A2216] text-[#FDBA74] border-[#F97316]/40'
                                : entry.status === 'dispatch'
                                  ? 'bg-[#172836] text-[#7DD3FC] border-[#38BDF8]/40'
                                  : 'bg-[#14291D] text-[#86EFAC] border-[#52B788]/40';
                          const badgeText =
                            entry.status === 'stall'
                              ? '停滯'
                              : entry.status === 'repair'
                                ? '修補'
                                : entry.status === 'dispatch'
                                  ? '調度'
                                  : '採集';

                          return (
                            <div
                              key={entry.id}
                              className="rounded-lg bg-[#171311] border border-[#D9C7A3]/15 px-2.5 py-2 space-y-1 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badgeClass}`}>
                                    {badgeText}
                                  </span>
                                  <span className="text-[#EFE3C8] font-medium truncate">{entry.actionText}</span>
                                </div>
                                <span className="text-[10px] font-mono-num text-[#A89B86] shrink-0">
                                  第{entry.day}天 {timeStr}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1 font-mono-num text-[10px]">
                                {(entry.gains.wood ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#1E291C] text-[#A3E635]">+{entry.gains.wood} 原木</span>
                                )}
                                {(entry.gains.stone ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#23262B] text-[#CBD5E1]">+{entry.gains.stone} 石塊</span>
                                )}
                                {(entry.gains.food ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#2D1F15] text-[#FDBA74]">+{entry.gains.food} 糧食</span>
                                )}
                                {(entry.gains.water ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#142733] text-[#7DD3FC]">+{entry.gains.water} 淡水</span>
                                )}
                                {(entry.gains.iron ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#261E29] text-[#E2E8F0]">+{entry.gains.iron} 鐵礦</span>
                                )}
                                {(entry.gains.repair ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#2B2012] text-[#FDE047]">+{entry.gains.repair}% 修補</span>
                                )}
                                {(entry.gains.campfireFuel ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#331B12] text-[#FB923C]">+{entry.gains.campfireFuel}s 營火</span>
                                )}
                                {(entry.gains.knowledgePoints ?? 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#182330] text-[#93C5FD]">+{entry.gains.knowledgePoints} 知識</span>
                                )}
                              </div>
                              {entry.stallReason && (
                                <div
                                  className={`text-[10px] ${
                                    entry.status === 'stall' ? 'text-[#FCA5A5]' : 'text-[#93C5FD]'
                                  }`}
                                >
                                  {entry.status === 'stall' ? '⚠️ ' : '💡 '}
                                  {entry.stallReason}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </section>

            {/* Officer Appointment (New Players Only) */}
            <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#F6C445]">新玩家官員任命（協助島主管理）</h3>
                <span className="text-[11px] text-[#C4B28F] font-mono-num">
                  現任：{civ.officerName ?? '暫無'}
                </span>
              </div>
              <p className="text-[11px] text-[#A89B86] leading-relaxed">
                只有「新玩家（登島 ≤ 2 天、非島主）」能受封為官員協助管理奴隸所，任命後所有奴隸產出效率立即提升 +25%！
              </p>
              <div className="space-y-1.5">
                {players.map((p) => {
                  const elig = isNewPlayerEligibleForOfficer(p, civ);
                  const isCurrentOfficer = civ.officerId === p.id;
                  const isPlayerLord = civ.lordId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg bg-[#1A1512] border border-[#D9C7A3]/15 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#EFE3C8] truncate">
                          {p.name}
                          {isPlayerLord && ' 👑島主'}
                          {isCurrentOfficer && ' 🎖️官員'}
                        </div>
                        <div className="text-[10px] font-mono-num text-[#C4B28F]">
                          登島 {p.daysSurvived} 天 · {p.daysSurvived <= 2 ? '新玩家' : '資深成員'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isLord || !elig.ok || isCurrentOfficer}
                        title={elig.reason}
                        onClick={() => onAppointOfficer(p.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] disabled:bg-[#251E1B] disabled:text-stone-500 text-[#16110E] text-[11px] font-bold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {isCurrentOfficer ? '任職中 ✓' : elig.ok ? '任命官員' : isPlayerLord ? '島主' : '非新玩家'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'economy' && (
          <>
            {/* Food Crisis Forecast Banner */}
            <section
              data-testid="economy-crisis-banner"
              className={`rounded-xl border p-3.5 space-y-2 ${
                economyReport.crisisLevel === 'critical'
                  ? 'bg-[#3B1316] border-[#EF4444]/60'
                  : economyReport.crisisLevel === 'warning'
                    ? 'bg-[#2B1F11] border-[#F6C445]/50'
                    : 'bg-[#12261C] border-[#52B788]/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  className={`text-xs font-bold ${
                    economyReport.crisisLevel === 'critical'
                      ? 'text-[#FCA5A5]'
                      : economyReport.crisisLevel === 'warning'
                        ? 'text-[#FDE047]'
                        : 'text-[#86EFAC]'
                  }`}
                >
                  {economyReport.verdictTitle}
                </h3>
                <span className="px-2 py-0.5 rounded bg-[#120E0D]/80 text-[11px] font-mono-num text-[#EFE3C8] whitespace-nowrap">
                  {slaveryAbolished
                    ? `自由百姓 ${economyReport.population} 人（已廢奴改稅）`
                    : `人口 ${economyReport.population} + 奴隸 ${economyReport.slaveCount}`}
                </span>
              </div>
              <p className="text-xs text-[#EFE3C8]/90 leading-relaxed">{economyReport.verdictDetail}</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {!slaveryAbolished && civ.activeSlaveTask !== 'storage' && civ.slaves > 0 && (
                  <button
                    type="button"
                    disabled={!isLord && !isOfficer}
                    onClick={() => onSetSlaveWorkflow('storage')}
                    className="px-2.5 py-1 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#16110E] text-[11px] font-bold cursor-pointer"
                  >
                    調度奴隸儲存糧食
                  </button>
                )}
                {island.structures.fishTrapLevel < 3 && (
                  <button
                    type="button"
                    onClick={() => onCraft('fish_trap')}
                    className="px-2.5 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/25 text-[#EFE3C8] text-[11px] font-semibold cursor-pointer"
                  >
                    擴建海岸漁網 Lv.{island.structures.fishTrapLevel + 1}
                  </button>
                )}
                {!slaveryAbolished && (
                  <button
                    type="button"
                    onClick={() => setTab('slaves')}
                    className="px-2.5 py-1 rounded-lg bg-[#1A1512] hover:bg-[#28201B] border border-[#D9C7A3]/20 text-[#C4B28F] text-[11px] cursor-pointer"
                  >
                    前往奴隸所調度
                  </button>
                )}
              </div>
            </section>

            {/* Economy KPI Cards */}
            <section className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">物資總產出 / 日</div>
                <div className="text-lg font-mono-num font-bold text-[#86EFAC]">
                  +{economyReport.dailyTotalOutput}
                </div>
                <div className="text-[10px] font-mono-num text-[#C4B28F]">
                  其中糧食日產 +{economyReport.dailyFoodOutput} 份
                </div>
              </div>
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">人口總消耗 / 日</div>
                <div className="text-lg font-mono-num font-bold text-[#FCA5A5]">
                  -{economyReport.dailyTotalDemand}
                </div>
                <div className="text-[10px] font-mono-num text-[#C4B28F]">
                  其中糧食消耗 -{economyReport.dailyFoodDemand} 份
                </div>
              </div>
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">糧食每日淨收支</div>
                <div
                  className={`text-lg font-mono-num font-bold ${
                    economyReport.netFoodBalance >= 0 ? 'text-[#86EFAC]' : 'text-[#EF4444]'
                  }`}
                >
                  {economyReport.netFoodBalance >= 0
                    ? `+${economyReport.netFoodBalance}`
                    : economyReport.netFoodBalance}{' '}
                  / 日
                </div>
                <div className="text-[10px] font-mono-num text-[#C4B28F]">
                  {economyReport.daysUntilFamine !== null
                    ? `預估 ${economyReport.daysUntilFamine} 天後見底`
                    : '目前無饑荒缺口'}
                </div>
              </div>
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">全島糧食總儲備</div>
                <div className="text-lg font-mono-num font-bold text-[#F6C445]">
                  {economyReport.totalFoodReserve} 份
                </div>
                <div className="text-[10px] font-mono-num text-[#C4B28F]">
                  國庫糧 {civ.treasury.food} + 島民背包料理
                </div>
              </div>
            </section>

            {/* Recharts Chart 1: Total Resource Output vs Population Consumption */}
            <section
              data-testid="economy-output-chart"
              className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#86EFAC]">
                  物資總產出與人口消耗趨勢（含未來 5 日預估）
                </h3>
              </div>
              <div className="w-full h-[195px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={160}>
                  <ComposedChart data={economyReport.trendSeries}>
                    <CartesianGrid stroke="#2E2520" strokeDasharray="3 3" />
                    <XAxis dataKey="dayLabel" tick={{ fill: '#C4B28F', fontSize: 10 }} />
                    <YAxis yAxisId="left" tick={{ fill: '#C4B28F', fontSize: 10 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#7DD3FC', fontSize: 10 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#171311',
                        borderColor: '#52B788',
                        fontSize: '11px',
                        color: '#EFE3C8',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="totalOutput"
                      name="物資總產出"
                      stroke="#52B788"
                      fill="#52B788"
                      fillOpacity={0.25}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="totalDemand"
                      name="人口總消耗"
                      fill="#EF4444"
                      radius={[3, 3, 0, 0]}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="population"
                      name="人口數"
                      stroke="#7DD3FC"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Recharts Chart 2: Food Output, Population Food Consumption & Reserve Forecast */}
            <section
              data-testid="economy-food-crisis-chart"
              className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2"
            >
              <h3 className="text-xs font-bold text-[#F6C445]">
                糧食危機預判：糧食產出、人口消耗與儲備曲線
              </h3>
              <div className="w-full h-[195px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={160}>
                  <AreaChart data={economyReport.trendSeries}>
                    <CartesianGrid stroke="#2E2520" strokeDasharray="3 3" />
                    <XAxis dataKey="dayLabel" tick={{ fill: '#C4B28F', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#C4B28F', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#171311',
                        borderColor: '#F6C445',
                        fontSize: '11px',
                        color: '#EFE3C8',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <ReferenceLine y={5} stroke="#EF4444" strokeDasharray="4 4" label={{ value: '危機線', fill: '#FCA5A5', fontSize: 10 }} />
                    <Area
                      type="monotone"
                      dataKey="foodReserve"
                      name="糧食安全儲備"
                      stroke="#F6C445"
                      fill="#F6C445"
                      fillOpacity={0.22}
                    />
                    <Area
                      type="monotone"
                      dataKey="foodProduction"
                      name="糧食日產出"
                      stroke="#52B788"
                      fill="#52B788"
                      fillOpacity={0.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="foodConsumption"
                      name="人口糧食消耗"
                      stroke="#F87171"
                      fill="#F87171"
                      fillOpacity={0.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </>
        )}

        {tab === 'history' && (
          <>
            {/* Summary KPI Grid */}
            <section className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">部落戰爭勝率</div>
                <div className="text-lg font-mono-num font-bold text-[#F6C445]">
                  {civ.battlesTotal > 0 ? Math.round((civ.warsWon / civ.battlesTotal) * 100) : 0}%
                </div>
                <div className="text-[10px] font-mono-num text-[#86EFAC]">
                  勝 {civ.warsWon} / 總戰役 {civ.battlesTotal}
                </div>
              </div>
              <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3">
                <div className="text-[11px] text-[#C4B28F]">衛星領土控制時間</div>
                <div className="text-lg font-mono-num font-bold text-[#86EFAC]">
                  {civ.territoryDays} 天
                </div>
                <div className="text-[10px] font-mono-num text-[#C4B28F]">
                  {slaveryAbolished
                    ? `總消耗 ${civ.totalConsumption} · 自由民納稅制`
                    : `總消耗 ${civ.totalConsumption} · 奴隸 ${civ.slaves}`}
                </div>
              </div>
            </section>

            {/* Recharts Chart 1: War Win Rate & Territory Control Time */}
            <section
              data-testid="history-winrate-chart"
              className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2"
            >
              <h3 className="text-xs font-bold text-[#F6C445]">
                戰爭勝率 (%) 與領土控制時間趨勢（Recharts）
              </h3>
              <div className="w-full h-[185px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={160}>
                  <ComposedChart data={safeHistoryLogs}>
                    <CartesianGrid stroke="#2E2520" strokeDasharray="3 3" />
                    <XAxis dataKey="day" tick={{ fill: '#C4B28F', fontSize: 10 }} unit="天" />
                    <YAxis yAxisId="left" domain={[0, 100]} tick={{ fill: '#F6C445', fontSize: 10 }} unit="%" />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#86EFAC', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#171311',
                        borderColor: '#D99B38',
                        fontSize: '11px',
                        color: '#EFE3C8',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar yAxisId="right" dataKey="territoryDays" name="領土控制時間(天)" fill="#52B788" radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="winRate"
                      name="戰爭勝率(%)"
                      stroke="#F6C445"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Recharts Chart 2: Resource Treasury vs Consumption & Slaves */}
            <section
              data-testid="history-treasury-chart"
              className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2"
            >
              <h3 className="text-xs font-bold text-[#7DD3FC]">
                {slaveryAbolished ? '物資消耗趨勢與國庫儲備變化' : '物資消耗趨勢、國庫儲備與奴隸規模變化'}
              </h3>
              <div className="w-full h-[185px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={160}>
                  <AreaChart data={safeHistoryLogs}>
                    <CartesianGrid stroke="#2E2520" strokeDasharray="3 3" />
                    <XAxis dataKey="day" tick={{ fill: '#C4B28F', fontSize: 10 }} unit="天" />
                    <YAxis tick={{ fill: '#C4B28F', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#171311',
                        borderColor: '#38BDF8',
                        fontSize: '11px',
                        color: '#EFE3C8',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      type="monotone"
                      dataKey="treasury"
                      name="國庫總儲備"
                      stroke="#38BDF8"
                      fill="#38BDF8"
                      fillOpacity={0.22}
                    />
                    <Area
                      type="monotone"
                      dataKey="consumption"
                      name="累計物資消耗"
                      stroke="#EF4444"
                      fill="#EF4444"
                      fillOpacity={0.18}
                    />
                    {!slaveryAbolished && (
                      <Area
                        type="monotone"
                        dataKey="slaves"
                        name="奴隸人數"
                        stroke="#D99B38"
                        fill="#D99B38"
                        fillOpacity={0.25}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};

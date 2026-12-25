import React, { useEffect, useRef, useState } from 'react';
import {
  analyzeIslandShortages,
  computeSlaveEfficiency,
  CRAFT_ITEM_GUIDES,
  SLAVE_WORKFLOW_DEFINITIONS,
} from '../shared/rules';
import { computeTalentBonuses } from '../shared/talent';
import type { IslandState, SlaveWorkflowId } from '../shared/types';

interface SlaveOverseerWidgetProps {
  island: IslandState;
  hiddenByDrawer: boolean;
  onSetSlaveWorkflow: (workflow: SlaveWorkflowId) => void;
  onOpenSlaveCamp: () => void;
}

export const SlaveOverseerWidget: React.FC<SlaveOverseerWidgetProps> = ({
  island,
  hiddenByDrawer,
  onSetSlaveWorkflow,
  onOpenSlaveCamp,
}) => {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : true
  );
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [localAdvice, setLocalAdvice] = useState<string | null>(null);
  const lastFetchedSigRef = useRef<string>('');

  const slaves = island.civilization.slaves;
  const seniorOverseers = island.civilization.seniorOverseers ?? 0;
  const knowledgePoints = island.civilization.knowledgePoints ?? 0;
  const focusResource = island.civilization.aiFocusResource ?? 'all';
  const activeTask = island.civilization.activeSlaveTask;
  const hasOfficer = Boolean(island.civilization.officerId);
  const talentBonuses = computeTalentBonuses(island.civilization.talentMarket);
  const efficiency = computeSlaveEfficiency(
    slaves,
    activeTask,
    island.environment.season,
    hasOfficer,
    seniorOverseers,
    focusResource,
    talentBonuses
  );
  const analysis = analyzeIslandShortages(island);

  const fetchAiAdvisor = async () => {
    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ islandId: island.id }),
      });
      const data = (await res.json()) as {
        advice?: string;
        error?: string;
        notice?: string;
      };
      if (!res.ok) {
        setAiError(data.error || '無法取得 AI 督導分析，請檢查金鑰設定。');
      } else if (data.advice) {
        setLocalAdvice(data.advice);
      }
    } catch {
      setAiError('連線至 AI 督導服務失敗，請稍後重試。');
    } finally {
      setLoadingAi(false);
    }
  };

  // Only keep signature ref synced for manual AI diagnostic trigger; rely on deterministic server summary by default
  useEffect(() => {
    lastFetchedSigRef.current = `${island.id}:${slaves}:${activeTask}:${island.day}`;
  }, [island.id, slaves, activeTask, island.day]);

  if (slaves <= 0 || hiddenByDrawer) return null;

  const recommendedWf =
    island.civilization.aiAdvisorRecommendedTask ?? analysis.recommendedWorkflow;
  const recommendedCraft =
    island.civilization.aiAdvisorRecommendedCraft ?? analysis.recommendedCraft;
  const recommendedCraftName = recommendedCraft
    ? CRAFT_ITEM_GUIDES[recommendedCraft]?.name ?? recommendedCraft
    : null;
  const displayAdvice = localAdvice || island.civilization.aiAdvisorNote;

  return (
    <aside
      aria-label="奴隸督導官 AI 提示視窗"
      data-testid="slave-overseer-widget"
      className="hidden md:block fixed right-4 top-[178px] z-20 pointer-events-auto"
    >
      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="hud-surface-warm border border-[#F6C445]/60 rounded-xl px-3 py-2 text-xs font-bold text-[#F6C445] shadow-xl flex items-center gap-2 cursor-pointer hover:bg-[#251E1B]"
        >
          <span>👁️ 奴隸督導官 ({slaves}名)</span>
          <span className="text-[11px] text-[#86EFAC] font-mono-num">
            {SLAVE_WORKFLOW_DEFINITIONS[activeTask].shortLabel}
          </span>
        </button>
      ) : (
        <div className="w-[min(290px,calc(100vw-1.5rem))] hud-surface-warm border border-[#F6C445]/45 rounded-xl p-3 shadow-2xl space-y-2.5">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#D9C7A3]/15 pb-1.5">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F6C445] flex items-center gap-1.5">
                <span>👁️ 奴隸督導官</span>
                <span className="px-1.5 py-0.5 rounded bg-[#2B2018] text-[#EFE3C8] font-mono-num text-[10px]">
                  {slaves} 奴隸
                </span>
              </div>
              <div className="text-[10px] text-[#C4B28F] font-mono-num">
                督導 {seniorOverseers} · 知識 {knowledgePoints} · 效率 {efficiency.efficiencyScore}%
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={fetchAiAdvisor}
                disabled={loadingAi}
                aria-label="重新進行 AI 分析"
                className="px-2 py-1 rounded bg-[#241D1A] hover:bg-[#332924] text-[10px] text-[#7DD3FC] font-semibold cursor-pointer disabled:opacity-50"
              >
                {loadingAi ? '分析中…' : 'AI診斷'}
              </button>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="收合奴隸督導官"
                className="px-1.5 py-1 rounded bg-[#181412] hover:bg-[#251E1B] text-[10px] text-[#C4B28F] cursor-pointer"
              >
                收合
              </button>
            </div>
          </div>

          {/* Current Task Yield Efficiency */}
          <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/15 px-2.5 py-1.5 space-y-0.5">
            <div className="text-[10px] text-[#86EFAC] font-semibold flex items-center justify-between gap-1">
              <span>當前產出效率{hasOfficer ? '（官員+25%）' : ''}</span>
              {focusResource !== 'all' && (
                <span className="text-[#7DD3FC]">
                  @AI {focusResource === 'food' ? '專注採果' : focusResource === 'wood' ? '伐木' : focusResource === 'stone' ? '採石' : focusResource === 'water' ? '集水' : '採鐵'}
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono-num text-[#EFE3C8]">{efficiency.headline}</div>
            <div className="text-[10px] text-[#C4B28F] leading-snug pt-0.5">
              {SLAVE_WORKFLOW_DEFINITIONS[activeTask].description}
            </div>
            {efficiency.talentBonusNote && (
              <div className="text-[10px] text-[#86EFAC] pt-0.5">
                🧑‍💼 主管疊加：{efficiency.talentBonusNote}
              </div>
            )}
          </div>

          {/* Island Resource Shortages */}
          {analysis.shortages.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-[#FCA5A5] font-semibold">物資短缺偵測</div>
              <div className="flex flex-wrap gap-1">
                {analysis.shortages.slice(0, 3).map((item) => (
                  <span
                    key={item.key}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num border ${
                      item.severity === 'critical'
                        ? 'bg-[#450A0A]/80 border-[#EF4444]/45 text-[#FECACA]'
                        : 'bg-[#2B2012] border-[#D99B38]/35 text-[#FDE047]'
                    }`}
                  >
                    {item.label} {item.current}/{item.target}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Latest Slave Log & Direct Gain Status */}
          {(() => {
            const latestLog = (island.civilization.slaveLogs ?? []).slice(-1)[0];
            if (!latestLog) return null;
            const gainItems = [
              latestLog.gains.wood ? `木+${latestLog.gains.wood}` : '',
              latestLog.gains.stone ? `石+${latestLog.gains.stone}` : '',
              latestLog.gains.food ? `糧+${latestLog.gains.food}` : '',
              latestLog.gains.water ? `水+${latestLog.gains.water}` : '',
              latestLog.gains.iron ? `鐵+${latestLog.gains.iron}` : '',
            ].filter(Boolean);
            return (
              <div
                data-testid="widget-latest-slave-log"
                className={`rounded-lg px-2.5 py-1.5 border text-[10px] space-y-0.5 ${
                  latestLog.status === 'stall'
                    ? 'bg-[#2C1416] border-[#F87171]/40 text-[#FECACA]'
                    : 'bg-[#121D16] border-[#52B788]/35 text-[#BBF7D0]'
                }`}
              >
                <div className="font-semibold truncate">
                  📜 {latestLog.actionText}
                </div>
                {gainItems.length > 0 && (
                  <div className="font-mono-num text-[#F6C445]">
                    最近入庫：{gainItems.join(' · ')}（一半背包・一半國庫）
                  </div>
                )}
                {latestLog.status === 'stall' && latestLog.stallReason && (
                  <div className="text-[#FCA5A5] leading-snug">⚠️ {latestLog.stallReason}</div>
                )}
              </div>
            );
          })()}

          {/* AI Strategic Advice Box */}
          <div className="rounded-lg bg-[#161A1E] border border-[#38BDF8]/35 p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-[#7DD3FC] font-bold">
              <span>🤖 AI 主動策略建議</span>
              {recommendedCraftName && (
                <span className="text-[#F6C445]">建議建造：{recommendedCraftName}</span>
              )}
            </div>
            {aiError ? (
              <p className="text-[11px] text-[#FCA5A5] leading-snug">{aiError}</p>
            ) : (
              <p className="text-[11px] text-[#E2E8F0] leading-snug">{displayAdvice}</p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 pt-0.5">
            {recommendedWf !== activeTask && (
              <button
                type="button"
                onClick={() => onSetSlaveWorkflow(recommendedWf)}
                className="flex-1 py-1.5 px-2 rounded-lg bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                切換為{SLAVE_WORKFLOW_DEFINITIONS[recommendedWf].shortLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSlaveCamp}
              className="flex-1 py-1.5 px-2 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/25 text-[#EFE3C8] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              奴隸所 &amp; 日誌
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};

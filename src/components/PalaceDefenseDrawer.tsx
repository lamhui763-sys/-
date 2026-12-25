import React, { useMemo } from 'react';
import {
  assessFormidableRebellion,
  PALACE_POST_COORDS,
  type PalaceCombatState,
  type PalacePostId,
} from '../game/palaceCombat';
import { PALACE_GATES, type PalaceGateId } from '../game/storybookMap';
import type { IslandState, MinisterRebellionEvent } from '../shared/types';

interface PalaceDefenseDrawerProps {
  island: IslandState;
  combat: PalaceCombatState;
  combatRevision: number;
  onClose: () => void;
  onToggleGate: (gateId: PalaceGateId) => void;
  onRepairGate: (gateId: PalaceGateId) => void;
  onAdjustGuard: (post: PalacePostId, delta: number) => void;
  onStartDrill: (scenario: 'drill_assassins' | 'drill_rebellion') => void;
  onStartRealRebellion?: (rebellion: MinisterRebellionEvent, extraTroops?: number) => void;
  onMobilizeSuppression?: (rebellion: MinisterRebellionEvent, extraTroops: number) => void;
  onStopDrill: () => void;
  onCloseAllGates: () => void;
  onOpenAllGates: () => void;
}

const POST_LIST: PalacePostId[] = [
  'escort',
  'wumen',
  'throne',
  'study_door',
  'bedchamber_door',
  'west_arch',
  'east_arch',
  'garden',
];

export const PalaceDefenseDrawer: React.FC<PalaceDefenseDrawerProps> = ({
  island,
  combat,
  combatRevision,
  onClose,
  onToggleGate,
  onRepairGate,
  onAdjustGuard,
  onStartDrill,
  onStartRealRebellion,
  onMobilizeSuppression,
  onStopDrill,
  onCloseAllGates,
  onOpenAllGates,
}) => {
  void combatRevision;
  const assessment = useMemo(() => assessFormidableRebellion(island), [island]);
  const activeRealReb = (island.civilization.feudal?.ministerRebellions ?? []).find((r) => r.active) ?? null;
  const aliveAttackers = combat.units.filter((u) => u.side === 'attacker' && u.alive).length;
  const aliveDefenders = combat.units.filter((u) => u.side === 'defender' && u.alive).length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4 pointer-events-auto"
      data-testid="palace-defense-drawer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[84vh] flex flex-col rounded-t-2xl sm:rounded-2xl border-2 border-[#D4AF37]/85 bg-[#1E1510] text-[#F5E6C8] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 px-3.5 py-2.5 bg-gradient-to-r from-[#5A1812] via-[#3D1810] to-[#28140E] border-b border-[#C8A464]/55 shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#FDE68A]">🛡️ 皇宮防禦・宮門・實時試演</div>
            <div className="text-[10px] text-[#DEC7A0]">
              開閉宮門、派駐禁軍護衛，並可安全試演宮內實時作戰（不損存檔）
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-[#2B1B12] hover:bg-[#3F281A] border border-[#C8A464]/60 text-[#FDE68A] text-[11px] font-bold shrink-0 cursor-pointer"
          >
            關閉
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-xs">
          {/* 0. REAL ACTIVE REBELLION SIEGE (Persists to live save!) */}
          {activeRealReb && (
            <div
              data-testid="real-rebellion-panel"
              className="rounded-xl border-2 border-[#EF4444] bg-gradient-to-b from-[#5A1210] to-[#2B0C0A] p-3 space-y-2 shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#FEF08A]">
                  🔥 真實叛變圍城：{activeRealReb.leaderName}（影響存檔！）
                </div>
                <span className="px-1.5 py-0.5 rounded bg-[#991B1B] text-[#FEE2E2] text-[10px] font-bold">
                  {activeRealReb.siegeStatus === 'palace_fallen' ? '待反擊' : '實戰'}
                </span>
              </div>
              <div className="text-[11px] text-[#FEE2E2] leading-relaxed">{activeRealReb.reason}</div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-num">
                <div className="rounded bg-[#1E0908] px-2 py-1">
                  叛軍戰力：<strong className="text-[#FCA5A5]">{activeRealReb.rebelPower}</strong>
                </div>
                <div className="rounded bg-[#1E0908] px-2 py-1">
                  叛軍部曲：<strong className="text-[#FDBA74]">{activeRealReb.rebelArmyUnits ?? 10} 隊</strong>
                </div>
                <div className="rounded bg-[#1E0908] px-2 py-1">
                  建議兵力：<strong className="text-[#86EFAC]">{activeRealReb.recommendedTroops ?? 20} 隊</strong>
                </div>
                <div className="rounded bg-[#1E0908] px-2 py-1">
                  將領需求：<strong className="text-[#FDE047]">{activeRealReb.recommendedGenerals ?? 2} 名</strong>
                </div>
              </div>
              {(activeRealReb.defectorNames?.length ?? 0) > 0 && (
                <div className="text-[10px] text-[#FECACA]">
                  ⚠️ 跟隨倒戈將領：{activeRealReb.defectorNames!.join('、')}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {onMobilizeSuppression && (
                  <button
                    type="button"
                    data-testid="mobilize-suppression-btn"
                    onClick={() => onMobilizeSuppression(activeRealReb, 4)}
                    className="py-2 rounded-xl bg-[#B45309] hover:bg-[#D97706] border border-[#FDE047] text-[#FFFBEB] font-bold text-[11px] cursor-pointer"
                  >
                    🪙 調 4 隊勤王援軍 (48金/180糧)
                  </button>
                )}
                {onStartRealRebellion && (
                  <button
                    type="button"
                    data-testid="start-real-rebellion-btn"
                    onClick={() => {
                      onStartRealRebellion(activeRealReb, 0);
                      onClose();
                    }}
                    className="py-2 rounded-xl bg-[#DC2626] hover:bg-[#EF4444] border border-[#FEF08A] text-white font-bold text-[11px] cursor-pointer"
                  >
                    ⚔️ 入宮親征迎戰（實戰）
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 1. Safe Live Battle Drills */}
          <div className="rounded-xl border border-[#F59E0B]/55 bg-[#2A1C12] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-[#FDE68A]">⚔️ 宮內實時試演戰鬥（安全練習，不損存檔）</div>
              {combat.active && (
                <span className="px-1.5 py-0.5 rounded bg-[#991B1B] text-[#FEE2E2] text-[10px] font-bold">
                  交戰中 {aliveDefenders} vs {aliveAttackers}
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#DEC7A0] leading-relaxed">
              按下後會在當前皇宮畫布生成真實敵我單位，請用方向鍵／WASD 走位，按「揮劍」或空白鍵親手迎戰。試演不會殺死大臣、不扣國庫、不重設存檔。
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="drill-assassins-btn"
                onClick={() => {
                  onStartDrill('drill_assassins');
                  onClose();
                }}
                className="py-2 rounded-xl bg-[#7C2D12] hover:bg-[#9A3412] border border-[#FDE047]/70 text-[#FEF3C7] font-bold text-[11px] cursor-pointer"
              >
                🗡️ 試演：刺客潛入朝堂
              </button>
              <button
                type="button"
                data-testid="drill-rebellion-btn"
                onClick={() => {
                  onStartDrill('drill_rebellion');
                  onClose();
                }}
                className="py-2 rounded-xl bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#FCA5A5]/70 text-[#FEE2E2] font-bold text-[11px] cursor-pointer"
              >
                🔥 試演：猛將強攻午門
              </button>
            </div>
            {combat.active && (
              <button
                type="button"
                data-testid="drill-stop-btn"
                onClick={onStopDrill}
                className="w-full py-1.5 rounded-lg bg-[#2B2017] hover:bg-[#3A2B1F] border border-[#C8A464]/50 text-[#FDE68A] font-bold text-[11px] cursor-pointer"
              >
                🔄 結束試演並復原宮門／護衛
              </button>
            )}
            {combat.lastResult && !combat.active && (
              <div className="rounded-lg bg-[#1A130D] border border-[#C8A464]/35 px-2.5 py-1.5 text-[10px] text-[#FEF08A]">
                上次戰果：{combat.lastResult.summary}
              </div>
            )}
          </div>

          {/* 2. Defensible Palace Gates */}
          <div className="rounded-xl border border-[#C8A464]/45 bg-[#261B13] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-[#FDE68A]">🚪 宮門開閉與城防耐久</div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={onCloseAllGates}
                  className="px-2 py-0.5 rounded bg-[#7F1D1D] border border-[#FCA5A5]/45 text-[#FEE2E2] text-[10px] font-bold cursor-pointer"
                >
                  全部閉門
                </button>
                <button
                  type="button"
                  onClick={onOpenAllGates}
                  className="px-2 py-0.5 rounded bg-[#166534] border border-[#86EFAC]/45 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
                >
                  全部開門
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {PALACE_GATES.map((g) => {
                const st = combat.gates[g.id];
                const pct = st ? Math.round((st.hp / st.maxHp) * 100) : 100;
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#1B130E] border border-[#C8A464]/25 px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-bold text-[11px] text-[#FEF3C7]">
                        <span>{g.name}</span>
                        <span
                          className={`text-[9px] px-1 rounded ${
                            st?.breached
                              ? 'bg-[#7F1D1D] text-[#FCA5A5]'
                              : st?.closed
                                ? 'bg-[#78350F] text-[#FDE047]'
                                : 'bg-[#166534]/70 text-[#86EFAC]'
                          }`}
                        >
                          {st?.breached ? '已攻破' : st?.closed ? '已關閉' : '開啟'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <div className="flex-1 h-1.5 rounded-full bg-[#3A2D22] overflow-hidden">
                          <div
                            className={`h-full ${pct > 50 ? 'bg-[#22C55E]' : pct > 20 ? 'bg-[#F59E0B]' : 'bg-[#EF4444]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-mono-num text-[#CBB38A] shrink-0">
                          {st?.hp ?? g.maxHp}/{g.maxHp}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {st && st.hp < st.maxHp && (
                        <button
                          type="button"
                          onClick={() => onRepairGate(g.id)}
                          className="px-2 py-1 rounded-md bg-[#1E3A5F] border border-[#60A5FA]/50 text-[#DBEAFE] text-[10px] font-bold cursor-pointer"
                        >
                          修復
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`gate-toggle-${g.id}`}
                        onClick={() => onToggleGate(g.id)}
                        className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer ${
                          st?.closed
                            ? 'bg-[#166534] border-[#86EFAC]/55 text-[#DCFCE7]'
                            : 'bg-[#78350F] border-[#FDE047]/55 text-[#FEF3C7]'
                        }`}
                      >
                        {st?.closed ? '開門' : '閉門'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Guard Posting */}
          <div className="rounded-xl border border-[#C8A464]/45 bg-[#261B13] p-2.5 space-y-2">
            <div className="font-bold text-[#FDE68A]">💂 禁軍派駐配置（隨駕＋各門）</div>
            <div className="grid grid-cols-2 gap-1.5">
              {POST_LIST.map((post) => {
                const count = combat.guardAssignments[post] ?? 0;
                const minVal = post === 'escort' ? 2 : 0;
                return (
                  <div
                    key={post}
                    className="flex items-center justify-between gap-1 rounded-lg bg-[#1B130E] border border-[#C8A464]/25 px-2 py-1.5"
                  >
                    <span className="text-[10px] font-bold text-[#E6D5B8] truncate">
                      {PALACE_POST_COORDS[post].label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={count <= minVal}
                        onClick={() => onAdjustGuard(post, -1)}
                        className="w-5 h-5 rounded bg-[#3A281A] disabled:opacity-35 text-[#FDE68A] text-xs font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-4 text-center font-mono-num text-[11px] font-bold text-[#FEF3C7]">
                        {count}
                      </span>
                      <button
                        type="button"
                        disabled={count >= 4}
                        onClick={() => onAdjustGuard(post, 1)}
                        className="w-5 h-5 rounded bg-[#3A281A] disabled:opacity-35 text-[#FDE68A] text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Formidable Rebel General Assessment */}
          <div className="rounded-xl border border-[#EF4444]/45 bg-[#2A1715] p-2.5 space-y-1.5">
            <div className="font-bold text-[#FCA5A5]">⚠️ 猛將叛變風險評估（依現有在職大臣計算）</div>
            <div className="text-[11px] text-[#FEE2E2] leading-relaxed">{assessment.warningText}</div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-num pt-1">
              <div className="rounded bg-[#1B100F] px-2 py-1">
                頭號猛將：<strong className="text-[#FDE68A]">{assessment.leaderName}</strong>
              </div>
              <div className="rounded bg-[#1B100F] px-2 py-1">
                叛軍戰力：<strong className="text-[#FCA5A5]">{assessment.leaderPower}</strong>
              </div>
              <div className="rounded bg-[#1B100F] px-2 py-1">
                平叛建議兵力：<strong className="text-[#86EFAC]">{assessment.recommendedTroops} 隊</strong>
              </div>
              <div className="rounded bg-[#1B100F] px-2 py-1">
                糧餉需求：<strong className="text-[#FDE047]">{assessment.recommendedGold}金 / {assessment.recommendedFood}糧</strong>
              </div>
            </div>
            {assessment.likelyDefectors.length > 0 && (
              <div className="text-[10px] text-[#FECACA] pt-1">
                可能搖擺倒戈將領：
                {assessment.likelyDefectors
                  .map((d) => `${d.name}（忠誠${d.loyalty}% / 倒戈風險${d.riskPct}%）`)
                  .join('、')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

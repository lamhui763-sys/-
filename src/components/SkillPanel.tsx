import React from 'react';
import {
  getDayPhase,
  getEnvironmentModifiers,
  getXpForNextLevel,
  MAX_SKILL_LEVEL,
  SEASON_DEFINITIONS,
  SKILL_DEFINITIONS,
  SKILL_XP_THRESHOLDS,
} from '../shared/rules';
import type { IslandState, Player, SkillId } from '../shared/types';

interface SkillPanelProps {
  island: IslandState;
  me: Player;
  onClose: () => void;
}

const SKILL_ORDER: SkillId[] = ['foraging', 'mining', 'crafting', 'cooking'];

const SKILL_ACCENTS: Record<SkillId, { bar: string; badge: string }> = {
  foraging: { bar: '#52B788', badge: 'text-[#86EFAC] border-[#52B788]/40 bg-[#182B20]' },
  mining: { bar: '#D99B38', badge: 'text-[#FDE047] border-[#D99B38]/40 bg-[#2C2214]' },
  crafting: { bar: '#60A5FA', badge: 'text-[#BAE6FD] border-[#60A5FA]/40 bg-[#152432]' },
  cooking: { bar: '#E87A90', badge: 'text-[#FBCFE8] border-[#E87A90]/40 bg-[#321B24]' },
};

export const SkillPanel: React.FC<SkillPanelProps> = ({ island, me, onClose }) => {
  const totalLevels = SKILL_ORDER.reduce((sum, id) => sum + (me.skills?.[id]?.level ?? 1), 0);
  const season = island.environment?.season ?? 'breeze';
  const dayPhase = getDayPhase(island.dayTime);
  const seasonMeta = SEASON_DEFINITIONS[season];
  const envMods = getEnvironmentModifiers(season, dayPhase);
  const phaseLabel = dayPhase === 'day' ? '白天' : dayPhase === 'dusk' ? '黃昏' : '黑夜';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="求生技能專精"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#0C0A09]/75 p-3 md:p-6 pointer-events-auto"
    >
      <div className="hud-surface-warm rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 md:px-6 py-3.5 border-b border-[#D9C7A3]/20">
          <div>
            <h2 className="font-display text-lg md:text-xl font-bold text-[#EFE3C8]">
              求生技能專精樹 · 總等級 Lv.{totalLevels}/{SKILL_ORDER.length * MAX_SKILL_LEVEL}
            </h2>
            <p className="text-xs text-[#C4B28F] mt-0.5">
              透過行動累積經驗解鎖高階製造！飽食 ≥ 50% 享 +25% 經驗 · 配偶在旁再享 +25% 經驗加成
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉技能專精面板"
            className="px-3 py-1.5 rounded-lg bg-[#251E1B] hover:bg-[#332A26] text-xs font-medium text-[#D9C7A3] cursor-pointer whitespace-nowrap"
          >
            關閉
          </button>
        </div>

        {/* Active Seasonal & Day-Night Environment Banner */}
        <div className="mx-4 md:mx-5 mt-3.5 rounded-xl bg-[#120E0D]/95 border border-[#D9C7A3]/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-semibold">
              <span style={{ color: seasonMeta.accentColor }}>
                當前環境：{seasonMeta.name}（{phaseLabel}）
              </span>
              <span className="font-mono-num text-[11px] text-[#A89B86]">
                第 {island.environment?.cycleCount ?? 1} 輪季節
              </span>
            </div>
            <p className="text-[11px] text-[#C4B28F]">{seasonMeta.description}</p>
          </div>
          <div className="flex items-center gap-2 font-mono-num text-[11px] text-[#EFE3C8] whitespace-nowrap">
            <span className="px-2 py-0.5 rounded bg-[#1E1916] border border-[#D9C7A3]/15">
              草木再生 ×{envMods.respawnMultiplier}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#1E1916] border border-[#D9C7A3]/15">
              礦脈再生 ×{envMods.rockRespawnMultiplier}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-4 md:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {SKILL_ORDER.map((skillId) => {
            const meta = SKILL_DEFINITIONS[skillId];
            const progress = me.skills?.[skillId] ?? { level: 1, xp: 0 };
            const level = Math.min(MAX_SKILL_LEVEL, Math.max(1, progress.level));
            const isMax = level >= MAX_SKILL_LEVEL;
            const prevThresh = SKILL_XP_THRESHOLDS[level - 1] ?? 0;
            const nextThresh = getXpForNextLevel(level);
            const span = Math.max(1, nextThresh - prevThresh);
            const pct = isMax
              ? 100
              : Math.max(0, Math.min(100, Math.round(((progress.xp - prevThresh) / span) * 100)));
            const accent = SKILL_ACCENTS[skillId];
            const envMult = envMods.skillXpMultipliers[skillId];

            return (
              <section
                key={skillId}
                className="rounded-xl bg-[#120E0D]/90 border border-[#D9C7A3]/20 p-3.5 flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-bold text-[#EFE3C8]">{meta.name}</h3>
                      {envMult !== 1 && (
                        <span
                          className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded ${
                            envMult > 1 ? 'bg-[#1D3526] text-[#86EFAC]' : 'bg-[#2C201E] text-[#FCA5A5]'
                          }`}
                        >
                          環境 ×{envMult}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#A89B86]">{meta.subtitle}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-xs font-mono-num font-bold whitespace-nowrap ${accent.badge}`}
                  >
                    Lv.{level}{isMax ? ' MAX' : ''}
                  </span>
                </div>

                {/* XP Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-[#C4B28F]">
                    <span>{isMax ? '已達宗師滿級' : `距離 Lv.${level + 1}`}</span>
                    <span>
                      {isMax ? `${progress.xp} XP` : `${progress.xp} / ${nextThresh} XP (${pct}%)`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#241D1A] overflow-hidden border border-[#D9C7A3]/15">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: accent.bar }}
                    />
                  </div>
                </div>

                {/* Lv.1-Lv.5 Unlocks */}
                <ul className="space-y-1 text-xs">
                  {meta.perks.map((perkText, idx) => {
                    const perkLv = idx + 1;
                    const unlocked = level >= perkLv;
                    return (
                      <li
                        key={perkLv}
                        className={`px-2.5 py-1.5 rounded-lg border leading-snug ${
                          unlocked
                            ? 'bg-[#1D281E]/75 border-[#52B788]/35 text-[#EFE3C8]'
                            : 'bg-[#171311] border-[#D9C7A3]/10 text-[#78716C]'
                        }`}
                      >
                        <span className="font-semibold mr-1">{unlocked ? '✓' : '🔒'}</span>
                        {perkText}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { IslandCrestSvg } from './SvgIcons';
import { ERA_DEFINITIONS } from '../shared/rules';
import type { EraId, Gender, IslandSummary } from '../shared/types';

export interface SavedProgressInfo {
  playerName: string;
  day: number;
  era: EraId;
  savedAt: number;
}

interface TitleScreenProps {
  name: string;
  onNameChange: (v: string) => void;
  gender: Gender;
  onGenderChange: (g: Gender) => void;
  islandId: string;
  onIslandIdChange: (id: string) => void;
  summary: IslandSummary | null;
  savedInfo?: SavedProgressInfo | null;
  onClearSave?: () => void;
  connecting: boolean;
  errorMsg: string | null;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  name,
  onNameChange,
  gender,
  onGenderChange,
  islandId,
  onIslandIdChange,
  summary,
  savedInfo,
  onClearSave,
  connecting,
  errorMsg,
  onStart,
}) => {
  const population = summary?.population ?? 0;
  const isForcedBaby = population > 30;
  const hasWaitingCradle = (summary?.waitingCradles ?? 0) > 0;
  const expectedRoleLabel = isForcedBaby
    ? 'BB 嬰兒（島上人數已超過 30 人，新玩家必須以 BB 身分加入）'
    : hasWaitingCradle
      ? 'BB 嬰兒（島上夫妻已備妥迎新搖籃，你將誕生為他們的小朋友！）'
      : '成人求生者（人數未超過 30 人，可用成人身分登島）';

  const savedEraLabel = savedInfo ? ERA_DEFINITIONS[savedInfo.era]?.name ?? '石器求生時代' : '';
  const displayDay = Math.max(savedInfo?.day ?? 1, summary?.day ?? 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStart();
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 md:p-10 pointer-events-auto">
      {/* Top quiet brand line */}
      <div className="flex items-center justify-between text-xs text-[#D9C7A3]/85">
        <span>多人聯機 · 荒島飢荒求生</span>
        <span className="font-mono-num">
          {summary ? `${summary.name} · 在線 ${population} 人 · 第 ${displayDay} 天` : '正在連線至島嶼…'}
        </span>
      </div>

      {/* Main asymmetric negative-space lockup */}
      <div className="my-auto max-w-md w-full hud-surface-warm rounded-2xl p-5 md:p-7">
        <div className="flex items-center gap-4 mb-5">
          <IslandCrestSvg className="w-14 h-14 shrink-0" />
          <div>
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-[#EFE3C8] text-stroke-dark">
              孤島餘生
            </h1>
            <p className="text-xs text-[#C4B28F] mt-0.5">
              Don&apos;t Starve: Castaway · 廣闊巨島、技能專精解鎖、聯機繁衍
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {savedInfo && (
            <div
              data-testid="saved-progress-banner"
              className="rounded-lg bg-[#14261C]/90 border border-[#86EFAC]/40 px-3.5 py-2.5 text-xs text-[#DCFCE7] flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-semibold text-[#86EFAC]">
                  已保存上次冒險進度：{savedInfo.playerName}
                </div>
                <div className="text-[11px] text-[#BBF7D0]/90 font-mono-num mt-0.5">
                  第 {savedInfo.day} 天 · {savedEraLabel}（斷線重連自動恢復）
                </div>
              </div>
              {onClearSave && (
                <button
                  type="button"
                  data-testid="clear-save-btn"
                  onClick={onClearSave}
                  className="shrink-0 px-2.5 py-1 rounded border border-[#FCA5A5]/45 text-[11px] text-[#FCA5A5] hover:bg-[#450A0A]/70 transition-colors cursor-pointer"
                >
                  重開一局
                </button>
              )}
            </div>
          )}

          <div>
            <label htmlFor="survivor-name" className="block text-xs font-medium text-[#D9C7A3] mb-1.5">
              求生者名稱
            </label>
            <input
              id="survivor-name"
              type="text"
              maxLength={16}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="輸入你的名字（例如：阿明）"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#120E0D] border border-[#D9C7A3]/30 text-sm text-[#EFE3C8] placeholder:text-stone-500 focus:outline-none focus:border-[#D9822B]"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#D9C7A3] mb-1.5">
              選擇性別
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onGenderChange('male')}
                aria-pressed={gender === 'male'}
                className={`py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  gender === 'male'
                    ? 'bg-[#355E72] border-[#93C5FD] text-white'
                    : 'bg-[#120E0D] border-[#D9C7A3]/25 text-[#C4B28F] hover:border-[#D9C7A3]/50'
                }`}
              >
                男性求生者
              </button>
              <button
                type="button"
                onClick={() => onGenderChange('female')}
                aria-pressed={gender === 'female'}
                className={`py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  gender === 'female'
                    ? 'bg-[#9E3E33] border-[#FDA4AF] text-white'
                    : 'bg-[#120E0D] border-[#D9C7A3]/25 text-[#C4B28F] hover:border-[#D9C7A3]/50'
                }`}
              >
                女性求生者
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="island-room" className="block text-xs font-medium text-[#D9C7A3] mb-1.5">
              島嶼頻道（輸入相同代號即可與朋友聯機）
            </label>
            <input
              id="island-room"
              type="text"
              maxLength={24}
              value={islandId}
              onChange={(e) => onIslandIdChange(e.target.value)}
              placeholder="main"
              className="w-full px-3.5 py-2 rounded-lg bg-[#120E0D] border border-[#D9C7A3]/30 text-sm font-mono-num text-[#EFE3C8] focus:outline-none focus:border-[#D9822B]"
            />
          </div>

          <div className="rounded-lg bg-[#120E0D]/90 border border-[#D9C7A3]/20 px-3.5 py-2.5 text-xs text-[#C4B28F] leading-relaxed">
            <div className="flex items-center justify-between font-medium text-[#EFE3C8] mb-1">
              <span>登島身分判定</span>
              <span className="font-mono-num text-[#D99B38]">{population} / 30 人</span>
            </div>
            <p className={isForcedBaby || hasWaitingCradle ? 'text-[#F6C445]' : 'text-[#86EFAC]'}>
              {expectedRoleLabel}
            </p>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-[#FCA5A5] bg-[#450A0A]/80 border border-[#F87171]/40 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            data-start="true"
            disabled={connecting}
            className="w-full py-3 px-5 rounded-xl bg-[#C94A38] hover:bg-[#DC5845] disabled:opacity-60 text-[#FFF8EB] font-bold text-base tracking-wide border border-[#F6C445]/35 transition-colors cursor-pointer"
          >
            {connecting ? '正在登島…' : savedInfo ? `繼續先前進度（第 ${savedInfo.day} 天）` : '踏上永恆荒島'}
          </button>
        </form>
      </div>

      {/* Bottom single-line flat control hint */}
      <div className="text-xs text-[#D9C7A3]/80 text-stroke-dark whitespace-nowrap overflow-hidden text-ellipsis">
        WASD 移動 · E 採集 · Space 攻擊 · C 文明航海 · B 登船/靠岸 · K 技能專精 · Tab 部落結婚 · P 暫停
      </div>
    </div>
  );
};


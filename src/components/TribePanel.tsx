import React from 'react';
import {
  BABY_MATERIAL_REQUIREMENTS,
  canMarry,
  checkBabyEligibility,
  distanceBetween,
  MAX_ADULT_POPULATION,
  MIN_POPULATION_FOR_BABY,
  PROFESSION_DEFINITIONS,
  SHIP_DEFINITIONS,
} from '../shared/rules';
import type { Inventory, IslandState, MarriageProposal, Player } from '../shared/types';

interface TribePanelProps {
  island: IslandState;
  me: Player;
  proposalsForMe: MarriageProposal[];
  onClose: () => void;
  onShare: (targetId: string, item: keyof Inventory, amount: number) => void;
  onCoopBuild: (targetId: string) => void;
  onCareBaby: (babyId: string) => void;
  onProposeMarriage: (targetId: string) => void;
  onRespondMarriage: (proposalId: string, accept: boolean) => void;
  onPrepareBaby: () => void;
}

export const TribePanel: React.FC<TribePanelProps> = ({
  island,
  me,
  proposalsForMe,
  onClose,
  onShare,
  onCoopBuild,
  onCareBaby,
  onProposeMarriage,
  onRespondMarriage,
  onPrepareBaby,
}) => {
  const players = Object.values(island.players);
  const others = players.filter((p) => p.id !== me.id);
  const population = players.length;
  const spouse = me.spouseId ? island.players[me.spouseId] : undefined;
  const babyCheck = checkBabyEligibility(me, spouse, population, island.structures);

  return (
    <aside
      aria-label="部落夥伴與社交"
      className="fixed top-4 right-4 bottom-4 z-30 w-[min(410px,calc(100vw-2rem))] hud-surface-warm rounded-2xl flex flex-col overflow-hidden pointer-events-auto"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#D9C7A3]/20">
        <div>
          <h2 className="font-display text-lg font-bold text-[#EFE3C8]">部落與社交</h2>
          <p className="text-xs text-[#C4B28F] font-mono-num">
            島上人數 {population} / {MAX_ADULT_POPULATION} · {population > MAX_ADULT_POPULATION ? '新成員限 BB' : '新成員為成人'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉部落面板"
          className="px-3 py-1.5 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/25 text-xs text-[#D9C7A3] cursor-pointer whitespace-nowrap"
        >
          關閉
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
        {proposalsForMe.length > 0 && (
          <section className="rounded-xl bg-[#3B171D]/95 border border-[#FDA4AF]/45 p-3.5 space-y-2.5">
            <h3 className="text-xs font-bold text-[#FECDD3]">收到求婚邀請</h3>
            {proposalsForMe.map((prop) => (
              <div key={prop.id} className="flex items-center justify-between gap-2">
                <span className="text-sm text-[#FFF1F2]">
                  {prop.fromName}（{prop.fromGender === 'male' ? '男' : '女'}）想與你結婚
                </span>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRespondMarriage(prop.id, true)}
                    className="px-2.5 py-1 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    答應結婚
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondMarriage(prop.id, false)}
                    className="px-2.5 py-1 rounded-lg bg-[#1F1A17] text-stone-300 text-xs cursor-pointer whitespace-nowrap"
                  >
                    婉拒
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <section className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#D99B38]">結婚與生小朋友條件</h3>
            {island.babyCradles.length > 0 && (
              <span className="text-xs text-[#F6C445] font-mono-num">
                待迎新搖籃 ×{island.babyCradles.length}
              </span>
            )}
          </div>

          <ul className="space-y-1.5 text-xs">
            <li className={babyCheck.checks.isMarriedOppositeGender ? 'text-[#86EFAC]' : 'text-[#C4B28F]'}>
              {babyCheck.checks.isMarriedOppositeGender ? '✓' : '○'} 1. 與異性夥伴結婚（
              {spouse ? `配偶：${spouse.name}` : '目前單身'}）
            </li>
            <li className={babyCheck.checks.populationInRange ? 'text-[#86EFAC]' : 'text-[#C4B28F]'}>
              {babyCheck.checks.populationInRange ? '✓' : '○'} 2. 島上人數須超過 {MIN_POPULATION_FOR_BABY} 人且不超過{' '}
              {MAX_ADULT_POPULATION} 人（目前 {population} 人）
            </li>
            <li
              className={
                babyCheck.checks.hasShelter &&
                babyCheck.checks.hasCampfire &&
                babyCheck.checks.hasEnoughResources
                  ? 'text-[#86EFAC]'
                  : 'text-[#C4B28F]'
              }
            >
              {babyCheck.checks.hasShelter &&
              babyCheck.checks.hasCampfire &&
              babyCheck.checks.hasEnoughResources
                ? '✓'
                : '○'}{' '}
              3. 物質條件：木屋 Lv.{island.structures.shelterLevel}/1 · 營火/火坑
              {island.structures.campfireLit ? '燃燒中' : '未點燃'} · 夫妻合計 原木≥
              {BABY_MATERIAL_REQUIREMENTS.wood} 食物≥{BABY_MATERIAL_REQUIREMENTS.food} 淡水≥
              {BABY_MATERIAL_REQUIREMENTS.water}
            </li>
            <li className="text-[#9E8E74]">
              • 4. 新成員加入：開啟迎新搖籃後，下一位登島玩家將成為你們的 BB；若島上人數超過 30 人，新玩家登島一律強制以 BB 身分加入。
            </li>
          </ul>

          <button
            type="button"
            disabled={!babyCheck.ok}
            onClick={onPrepareBaby}
            className="w-full py-2 px-3 rounded-lg bg-[#D9822B] hover:bg-[#EA933A] disabled:bg-[#231D1A] disabled:text-stone-500 text-[#171311] font-bold text-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {babyCheck.ok
              ? '條件齊備：準備迎接新生命（消耗夫妻物資開啟搖籃）'
              : '尚未達成生小朋友條件'}
          </button>
        </section>

        <section className="space-y-2.5">
          <h3 className="text-xs font-bold text-[#D99B38]">
            島上其他成員（{others.length} 位）
          </h3>

          {others.length === 0 ? (
            <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/15 p-4 text-xs text-[#C4B28F] leading-relaxed">
              目前只有你一個人在這座荒島上。點擊「邀請聯機」或開啟新分頁加入同一頻道，第二位玩家登島後即可合作、對話與結婚！
            </div>
          ) : (
            others.map((other) => {
              const dist = Math.round(distanceBetween(me.x, me.y, other.x, other.y));
              const marryCheck = canMarry(me, other);
              const isSpouse = me.spouseId === other.id;

              return (
                <div
                  key={other.id}
                  className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#EFE3C8] flex items-center gap-1.5 flex-wrap">
                        <span>{other.name}</span>
                        {other.profession !== 'none' && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded font-bold text-[#14110F]"
                            style={{ backgroundColor: PROFESSION_DEFINITIONS[other.profession].color }}
                          >
                            {PROFESSION_DEFINITIONS[other.profession].name}
                          </span>
                        )}
                        {other.shipTier > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0C2D3C] border border-[#38BDF8]/40 text-[#7DD3FC]">
                            {SHIP_DEFINITIONS[other.shipTier as 1 | 2 | 3].name}
                          </span>
                        )}
                        {isSpouse && <span className="text-xs text-[#FDA4AF]">♥ 配偶</span>}
                      </div>
                      <div className="text-xs text-[#C4B28F] font-mono-num">
                        {other.gender === 'male' ? '男' : '女'} ·{' '}
                        {other.role === 'baby' ? `BB 嬰兒（成長 ${other.growth}%）` : '成人'} ·{' '}
                        {other.spouseName ? `已婚（${other.spouseName}）` : '單身'} · 距離 {dist}m
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onShare(other.id, me.inventory.cookedFood > 0 ? 'cookedFood' : 'food', 1)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      分享食物 +1
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'water', 1)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      分享淡水 +1
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'wood', 2)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      分享原木 +2
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'twigs', 2)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      樹枝 +2
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'flint', 1)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      燧石 +1
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'iron', 1)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      鐵礦 +1
                    </button>
                    <button
                      type="button"
                      onClick={() => onShare(other.id, 'coal', 1)}
                      className="px-2 py-1 rounded-lg bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/15 text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
                    >
                      煤炭 +1
                    </button>
                    {me.role === 'adult' && other.role === 'adult' && (
                      <button
                        type="button"
                        onClick={() => onCoopBuild(other.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#2B4C35] hover:bg-[#345C3F] text-xs text-[#D1FAE5] cursor-pointer whitespace-nowrap"
                      >
                        合作建木屋
                      </button>
                    )}
                    {me.role === 'adult' && other.role === 'baby' && (
                      <button
                        type="button"
                        onClick={() => onCareBaby(other.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#7C4A21] hover:bg-[#965A29] text-xs text-[#FEF3C7] cursor-pointer whitespace-nowrap"
                      >
                        餵養照顧 BB
                      </button>
                    )}
                    {!isSpouse && (
                      <button
                        type="button"
                        disabled={!marryCheck.ok}
                        title={marryCheck.reason}
                        onClick={() => onProposeMarriage(other.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#9E3E33] hover:bg-[#B84B3C] disabled:bg-[#231D1A] disabled:text-stone-500 text-xs text-white cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {marryCheck.ok ? '請求結婚' : marryCheck.reason === '需要不同性別的夥伴才能選擇結婚' ? '同性不可婚' : '請求結婚'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>
    </aside>
  );
};

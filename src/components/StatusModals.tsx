import React from 'react';
import { CRAFT_ITEM_GUIDE_LIST, type CraftGuideCategory } from '../shared/rules';
import type { Gender, Player } from '../shared/types';

interface PauseModalProps {
  onResume: () => void;
  onCopyInvite: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onCopyInvite,
  onReturnTitle,
}) => {
  const [confirmExit, setConfirmExit] = React.useState(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="遊戲暫停"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/80 p-4 pointer-events-auto"
    >
      <div className="hud-surface-warm rounded-2xl max-w-sm w-full p-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#EFE3C8]">暫停求生</h2>
        <p className="text-sm text-[#C4B28F]">
          單人時世界晝夜、饑渴與奴隸結算已同步暫停；點擊「繼續求生」即恢復運作。
        </p>
        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-xl bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] font-bold text-sm cursor-pointer"
          >
            繼續求生
          </button>
          <button
            type="button"
            onClick={onCopyInvite}
            className="w-full py-2.5 px-4 rounded-xl bg-[#251E1B] hover:bg-[#332A26] border border-[#D9C7A3]/30 text-[#EFE3C8] font-medium text-sm cursor-pointer"
          >
            複製聯機邀請連結
          </button>
          {!confirmExit ? (
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#15110F] hover:bg-[#221B18] border border-[#D9C7A3]/15 text-[#C4B28F] font-medium text-sm cursor-pointer"
            >
              離開島嶼返回主畫面
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onReturnTitle}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#FCA5A5]/50 text-[#FEE2E2] font-bold text-xs cursor-pointer"
              >
                確認返回主畫面
              </button>
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="px-4 py-2.5 rounded-xl bg-[#251E1B] border border-[#D9C7A3]/25 text-[#EFE3C8] text-xs cursor-pointer"
              >
                取消
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface GuideModalProps {
  onClose: () => void;
}

const GUIDE_CATEGORY_LABELS: Record<CraftGuideCategory, string> = {
  camp: '營地建築（木屋 · 集水器 · 漁網 · 科學 · 燈塔）',
  fire: '照明 · 火源 · 烹飪醫療',
  tools: '工具 · 戰鬥裝備',
  survival: '精神與隨身配件',
};

const GUIDE_CATEGORY_ORDER: CraftGuideCategory[] = ['camp', 'fire', 'tools', 'survival'];

export const GuideModal: React.FC<GuideModalProps> = ({ onClose }) => {
  const [tab, setTab] = React.useState<'catalog' | 'rules'>('catalog');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="荒島求生指南"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/80 p-4 pointer-events-auto"
    >
      <div className="hud-surface-warm rounded-2xl max-w-2xl w-full p-5 md:p-6 space-y-4 max-h-[86vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <h2 className="font-display text-lg md:text-xl font-bold text-[#EFE3C8]">飢荒孤島生存指南與建築功能一覽</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉指南"
            className="px-3 py-1 rounded-lg bg-[#251E1B] text-xs text-[#D9C7A3] hover:bg-[#332A26] cursor-pointer whitespace-nowrap"
          >
            關閉
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-[#D9C7A3]/20 pb-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'catalog'
                ? 'bg-[#D99B38] text-[#16110E]'
                : 'bg-[#1D1715] text-[#C4B28F] hover:text-[#EFE3C8]'
            }`}
          >
            建築與道具功能圖鑑
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'rules'
                ? 'bg-[#D99B38] text-[#16110E]'
                : 'bg-[#1D1715] text-[#C4B28F] hover:text-[#EFE3C8]'
            }`}
          >
            部落與環境規則
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll pr-1">
          {tab === 'catalog' ? (
            <div className="space-y-4 text-xs leading-relaxed">
              {GUIDE_CATEGORY_ORDER.map((category) => {
                const items = CRAFT_ITEM_GUIDE_LIST.filter((item) => item.category === category);
                return (
                  <section key={category} className="space-y-2">
                    <h3 className="text-xs font-bold text-[#F6C445] tracking-wide">
                      {GUIDE_CATEGORY_LABELS[category]}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#120E0D]/90 border border-[#D9C7A3]/20 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#EFE3C8]">{item.name}</span>
                            <span className="text-[11px] font-mono-num text-[#D99B38] whitespace-nowrap">
                              {item.unlockLabel}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-num text-[#A89B86]">
                            材料：{item.costLabel}
                          </div>
                          <p className="text-xs text-[#C4B28F] leading-relaxed">{item.summary}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 text-sm text-[#C4B28F] leading-relaxed">
              <div>
                <h3 className="font-semibold text-[#D99B38]">1. 人類歷史六大文明進程（原始 → 現代）</h3>
                <p>開局從「原始石器社會」起步，依序達成各時期建築、國庫物資奉獻與歷史積累條件，即可跨越「農耕定居 → 青銅城邦 → 封建社會 → 工業蒸汽 → 現代資訊文明」。每個時期都必須滿足真實的基礎建設與資源儲備才能進階！</p>
              </div>
              <div>
                <h3 className="font-semibold text-[#D99B38]">2. 封建社會分工、造船航海與攻佔島嶼 [C] / [B]</h3>
                <p>推進至「封建社會」後，成年求生者可在【文明航海 [C]】選擇「農民、士兵、工匠鐵匠、學者、水手領航員」五大職業分工。在海岸修築「造船塢」並鍛造木帆船、鐵甲艦或現代驅逐艦後，按 [B] 登船出海航向極北冰島、東北煤島或東南黃金無人島登陸佔領，或集結艦隊遠征攻佔其他玩家的島嶼頻道！</p>
              </div>
              <div>
                <h3 className="font-semibold text-[#D99B38]">3. Perlin Noise 八大生態群系與荒野資源</h3>
                <p>7600×5600 群島由 Perlin 噪聲生成「草地營地、幽深針葉林、金黃莽原、礦石岩地、紫暗沼澤、炙熱沙漠、凜冬雪地、熱帶沙灘」與三座衛星無人島，新增沙漠仙人掌、極地冰礦、鐵礦石脈與煤炭礦層，以及皮弗婁牛、高腳鳥、沼澤觸手、獵犬、蜘蛛與沙蟹。</p>
              </div>
              <div>
                <h3 className="font-semibold text-[#D99B38]">4. 技能專精、季節循環與結婚生育</h3>
                <p>飢餓消耗溫和，可專心鍛鍊四大技能（Lv.1～5）應對「微風、雨季、暖陽、寒霜」環境變化。異性成年夥伴可於「部落結婚 [Tab]」求婚結為夫妻；超過 10 人且備妥木屋、營火與物資時可迎接 BB，超過 30 人則新成員強制以 BB 身分登島。</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  player: Player | null;
  population: number;
  heirName?: string | null;
  officerName?: string | null;
  respawning?: boolean;
  respawnError?: string | null;
  onRespawn: (gender: Gender) => void;
  onReturnTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  player,
  population,
  heirName = null,
  officerName = null,
  respawning = false,
  respawnError = null,
  onRespawn,
  onReturnTitle,
}) => {
  const [nextGender, setNextGender] = React.useState<Gender>(player?.gender ?? 'male');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="求生結束"
      data-testid="gameover-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/86 p-4 pointer-events-auto"
    >
      <div className="hud-surface-warm rounded-2xl max-w-md w-full p-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#EF4444]">你已倒下 · 靈魂離散</h2>
        <p className="text-sm text-[#C4B28F]">
          在荒島的飢餓、暗影或野獸襲擊中耗盡了生命，但永恆領域允許你再度甦醒。
        </p>

        <div className="grid grid-cols-3 gap-2.5 text-center bg-[#120E0D] rounded-xl p-3 border border-[#D9C7A3]/20">
          <div>
            <div className="text-[11px] text-[#C4B28F]">存活天數</div>
            <div className="font-mono-num text-lg font-bold text-[#EFE3C8]">
              {player?.daysSurvived ?? 1} 天
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#C4B28F]">島上人數</div>
            <div className="font-mono-num text-lg font-bold text-[#EFE3C8]">
              {population} 人
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#C4B28F]">身分別</div>
            <div className="text-sm font-semibold text-[#D99B38] mt-0.5">
              {population > 30 ? 'BB 嬰兒' : '成人'}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#1C1613] border border-[#D99B38]/35 px-3 py-2 text-xs text-[#EFE3C8] leading-relaxed space-y-1">
          <div>
            <span className="font-bold text-[#FDE047]">重生說明：</span>
            會遺失 <strong>30% 背包物資</strong>；但 <strong>70% 背包物資、工具裝備、部落國庫、所有建築、技能與船艦</strong>都會完整保留。
          </div>
          <div className="text-[#BAE6FD]">
            <span className="font-bold">繼承安排：</span>
            {heirName
              ? `將由您指定的繼承人「${heirName}」暫代主持領地政務，重生後可立即復職。`
              : officerName
                ? `暫未指定繼承人，將由現任官員「${officerName}」代管領地事務。`
                : '暫未指定繼承人，領地與國庫將保留待您重生後親自執掌（可在人才管理指定繼承人）。'}
          </div>
        </div>

        {respawnError && (
          <div
            role="alert"
            data-testid="respawn-error"
            className="rounded-xl bg-[#450A0A]/95 border border-[#F87171]/60 px-3 py-2 text-xs font-semibold text-[#FECACA]"
          >
            ⚠️ {respawnError}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={respawning}
            data-testid="respawn-male-btn"
            onClick={() => {
              setNextGender('male');
              onRespawn('male');
            }}
            className={`py-2 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-60 ${
              nextGender === 'male'
                ? 'bg-[#355E72] border-[#93C5FD] text-white'
                : 'bg-[#120E0D] border-[#D9C7A3]/20 text-[#C4B28F]'
            }`}
          >
            {respawning && nextGender === 'male' ? '正在重生…' : '男性重生'}
          </button>
          <button
            type="button"
            disabled={respawning}
            data-testid="respawn-female-btn"
            onClick={() => {
              setNextGender('female');
              onRespawn('female');
            }}
            className={`py-2 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-60 ${
              nextGender === 'female'
                ? 'bg-[#9E3E33] border-[#FDA4AF] text-white'
                : 'bg-[#120E0D] border-[#D9C7A3]/20 text-[#C4B28F]'
            }`}
          >
            {respawning && nextGender === 'female' ? '正在重生…' : '女性重生'}
          </button>
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            data-start="true"
            data-testid="respawn-confirm-btn"
            disabled={respawning}
            onClick={() => onRespawn(nextGender)}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#C94A38] hover:bg-[#DC5845] disabled:bg-[#7A352C] disabled:cursor-wait text-[#FFF8EB] font-bold text-sm cursor-pointer"
          >
            {respawning ? '正在重生…' : '重新登島'}
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="py-2.5 px-4 rounded-xl bg-[#251E1B] hover:bg-[#332A26] text-[#D9C7A3] text-sm cursor-pointer"
          >
            主畫面
          </button>
        </div>
      </div>
    </div>
  );
};

interface InviteModalProps {
  islandId: string;
  inviteUrl: string;
  localUrl?: string;
  isDevPreviewHost?: boolean;
  onClose: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  islandId,
  inviteUrl,
  localUrl,
  isDevPreviewHost = false,
  onClose,
}) => {
  const [copiedTarget, setCopiedTarget] = React.useState<'shared' | 'local' | null>(null);

  const handleCopy = async (text: string, target: 'shared' | 'local') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      setCopiedTarget(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="邀請朋友聯機"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/80 p-4 pointer-events-auto"
    >
      <div className="hud-surface-warm rounded-2xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#EFE3C8]">邀請朋友一同登島</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉邀請視窗"
            className="px-3 py-1 rounded-lg bg-[#251E1B] text-xs text-[#D9C7A3] hover:bg-[#332A26] cursor-pointer"
          >
            關閉
          </button>
        </div>

        <div className="rounded-xl bg-[#120E0D] border border-[#D9C7A3]/20 p-3.5 space-y-2 text-xs text-[#C4B28F] leading-relaxed">
          <p>
            <strong className="text-[#EFE3C8]">目前島嶼頻道：</strong>
            <span className="font-mono-num text-[#F6C445]">{islandId || 'main'}</span>
          </p>
          {isDevPreviewHost ? (
            <p className="rounded-lg bg-[#3A1F18]/80 border border-[#E25544]/35 px-2.5 py-2 text-[#FFD6CF]">
              <strong>為何朋友打開會顯示 Page not found？</strong>
              <br />
              網址開頭為 <span className="font-mono-num">ais-dev-</span> 的是開發者私人預覽網址，他人無法直接開啟。請先點擊畫面右上角「Share / 分享」發布應用，再傳送下方 <span className="font-mono-num text-[#86EFAC]">ais-pre-</span> 開頭的公開連結給朋友！
            </p>
          ) : (
            <p>1. 請複製下方公開分享連結傳給朋友，讓大家開啟同一個網址並登入同一座島。</p>
          )}
          <p>2. 朋友開啟後，輸入名稱、選擇性別，並確認「島嶼頻道」相同（預設 main）即可同島求生。</p>
          <p>3. 若要在自己裝置快速測試多人聯機，可直接使用目前視窗開兩個分頁。</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="invite-url-input" className="block text-xs text-[#D9C7A3]">
            {isDevPreviewHost ? '公開分享聯機網址（給朋友用 · ais-pre）' : '聯機邀請網址'}
          </label>
          <div className="flex gap-2">
            <input
              id="invite-url-input"
              type="text"
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0E0B0A] border border-[#D9C7A3]/25 text-xs font-mono-num text-[#EFE3C8]"
            />
            <button
              type="button"
              onClick={() => handleCopy(inviteUrl, 'shared')}
              className="px-3.5 py-2 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {copiedTarget === 'shared' ? '已複製' : '複製連結'}
            </button>
          </div>
        </div>

        {isDevPreviewHost && localUrl && (
          <div className="space-y-1.5 pt-1 border-t border-[#D9C7A3]/10">
            <label htmlFor="invite-local-url-input" className="block text-[11px] text-[#9E8E72]">
              本機開發雙開網址（僅限自己同帳號瀏覽器分頁測試）
            </label>
            <div className="flex gap-2">
              <input
                id="invite-local-url-input"
                type="text"
                readOnly
                value={localUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#0E0B0A] border border-[#D9C7A3]/15 text-[11px] font-mono-num text-[#B5A589]"
              />
              <button
                type="button"
                onClick={() => handleCopy(localUrl, 'local')}
                className="px-3 py-1.5 rounded-lg bg-[#251E1B] hover:bg-[#332A26] text-[#EFE3C8] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                {copiedTarget === 'local' ? '已複製' : '複製測試網址'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

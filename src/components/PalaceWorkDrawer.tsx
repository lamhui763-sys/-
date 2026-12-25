import React, { useMemo, useState } from 'react';
import type {
  FeudalMemorial,
  IslandState,
  MemorialKind,
  TalentCandidate,
} from '../shared/types';
import { inferSuggestionFromDialogueLog } from '../shared/governance';
import { InnerCourtLedgerCard } from './InnerCourtLedgerCard';

export type PalaceDrawerMode = 'throne' | 'study' | 'inner_court' | 'bedchamber' | 'garden' | 'minister';

export interface PalaceDrawerState {
  mode: PalaceDrawerMode;
  talentId?: string;
}

interface PalaceWorkDrawerProps {
  drawer: PalaceDrawerState;
  island: IslandState;
  onClose: () => void;
  onSwitchMode: (mode: PalaceDrawerMode, talentId?: string) => void;
  onOpenFullFeudal: (tab: string) => void;
  // Throne / Memorials & Cabinet
  onResolveMemorial: (memorialId: string, decision: 'approve' | 'reject') => void;
  onConsultMemorial: (memorialId: string) => void;
  onDraftMemorial: (kind?: MemorialKind) => void;
  onCabinetAction: (action: 'generate_brief' | 'approve_brief' | 'reject_brief') => void;
  onReturnFromExpedition?: () => void;
  // Study / Price Office
  onPriceOfficeAction: (
    action: 'establish' | 'release_grain' | 'buy_reserve' | 'crackdown_hoarders' | 'toggle_tax_relief'
  ) => void;
  // Bedchamber / Garden rest
  onRest: () => void;
  // Direct Minister dialogue & actions
  onTalkToMinister: (
    targetTalentId: string,
    intent: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe',
    promptText?: string
  ) => void;
  onApproveMinisterSuggestion?: (targetTalentId: string, logIndex: number, logId?: string) => void;
  onInvestigateMinister: (targetTalentId: string) => void;
  onMinisterAction: (targetTalentId: string, action: 'arrest' | 'pardon' | 'strip_power' | 'execute') => void;
  onInnerCourtTransfer?: (direction: 'treasury_to_inner' | 'inner_to_treasury', gold: number, food: number) => void;
  onInnerCourtStaff?: (role: 'maids' | 'eunuchs' | 'artisans', delta: number) => void;
}

const MODE_META: Record<PalaceDrawerMode, { icon: string; title: string; subtitle: string }> = {
  throne: { icon: '👑', title: '太和朝堂・御批政務', subtitle: '接見百官、御批奏摺、審閱內閣簡報' },
  study: { icon: '📜', title: '御書房・日常國政', subtitle: '稅糧日報、平準物價、東廠密報與發令' },
  inner_court: { icon: '🪙', title: '內務府・內帑與國庫分帳', subtitle: '皇帝私庫獨立結算（宮女・太監・工匠・侍衛）' },
  bedchamber: { icon: '🛏️', title: '乾清寢宮・聖躬休養', subtitle: '歇息復原體力，檢視今日朝廷結算' },
  garden: { icon: '🌸', title: '御花園・飲茶亭', subtitle: '品茗散步、非正式與朝臣閒話探意' },
  minister: { icon: '🗣️', title: '召見朝臣・面聖對話', subtitle: '直接問策、指派差務、安撫或察查忠奸' },
};

const QUICK_INTENTS: Array<{
  id: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe';
  label: string;
  color: string;
}> = [
  { id: 'ask_advice', label: '問策', color: 'bg-[#1E3A5F] border-[#60A5FA]/60 text-[#DBEAFE]' },
  { id: 'assign_duty', label: '派務', color: 'bg-[#3B2F18] border-[#FBBF24]/60 text-[#FEF3C7]' },
  { id: 'appease', label: '安撫', color: 'bg-[#164E38] border-[#4ADE80]/60 text-[#DCFCE7]' },
  { id: 'warn', label: '敲打', color: 'bg-[#6B3B0E] border-[#FB923C]/60 text-[#FFEDD5]' },
  { id: 'probe', label: '試探', color: 'bg-[#4C1D42] border-[#E879F9]/60 text-[#FAE8FF]' },
];

export const PalaceWorkDrawer: React.FC<PalaceWorkDrawerProps> = ({
  drawer,
  island,
  onClose,
  onSwitchMode,
  onOpenFullFeudal,
  onResolveMemorial,
  onConsultMemorial,
  onDraftMemorial,
  onCabinetAction,
  onReturnFromExpedition,
  onPriceOfficeAction,
  onRest,
  onTalkToMinister,
  onApproveMinisterSuggestion,
  onInvestigateMinister,
  onMinisterAction,
  onInnerCourtTransfer,
  onInnerCourtStaff,
}) => {
  const [customPrompt, setCustomPrompt] = useState('');
  const [selectedMinisterId, setSelectedMinisterId] = useState<string | undefined>(drawer.talentId);

  const feudal = island.civilization.feudal;
  const treasury = island.civilization.treasury;
  const hired: TalentCandidate[] = useMemo(
    () => island.civilization.talentMarket?.hired ?? [],
    [island.civilization.talentMarket?.hired]
  );
  const activeMinisters = useMemo(() => hired.filter((t) => !t.arrested), [hired]);

  const memorials: FeudalMemorial[] = useMemo(
    () => feudal?.government?.memorials ?? [],
    [feudal?.government?.memorials]
  );
  const pendingMemorials = useMemo(
    () => memorials.filter((m) => m.status === 'pending' || m.status === 'debated'),
    [memorials]
  );

  const currentMinister = useMemo(() => {
    const id = drawer.talentId ?? selectedMinisterId ?? activeMinisters[0]?.id;
    return hired.find((t) => t.id === id) ?? activeMinisters[0] ?? null;
  }, [drawer.talentId, selectedMinisterId, hired, activeMinisters]);

  const meta = MODE_META[drawer.mode];
  const brief = feudal?.cabinet?.currentBrief ?? null;
  const harvest = feudal?.harvest;
  const priceOffice = feudal?.priceOffice;
  const spyAgency = feudal?.spyAgency;
  const bandits = feudal?.bandits;
  const popReport = feudal?.lastPopulationReport;
  const regency = feudal?.regency;
  const isRegentHolding = regency?.authorityHolder === 'regent';
  const recentLedger = useMemo(() => (feudal?.ledger ?? []).slice(-6).reverse(), [feudal?.ledger]);

  const handleSendDialogue = (intent: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe') => {
    if (!currentMinister) return;
    const text = customPrompt.trim();
    onTalkToMinister(currentMinister.id, intent, text || undefined);
    setCustomPrompt('');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4 pointer-events-auto"
      data-testid="palace-work-drawer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[84vh] sm:max-h-[82vh] flex flex-col rounded-t-2xl sm:rounded-2xl border-2 border-[#D4AF37]/80 bg-[#1F1711] text-[#F5E6C8] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Imperial Header */}
        <div className="flex items-start justify-between gap-2 px-3.5 py-2.5 bg-gradient-to-r from-[#4A1C12] via-[#3A1D12] to-[#2B180F] border-b border-[#C8A464]/50 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#FDE68A]">
              <span>{meta.icon}</span>
              <span className="truncate">{meta.title}</span>
              <span className="text-[10px] font-normal text-[#E5C993] shrink-0">第 {island.day} 天</span>
            </div>
            <div className="text-[10px] text-[#D7C098] leading-snug">{meta.subtitle}</div>
          </div>
          <button
            type="button"
            data-testid="palace-drawer-close"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-[#2B1B12] hover:bg-[#3F281A] border border-[#C8A464]/60 text-[#FDE68A] text-[11px] font-bold shrink-0 cursor-pointer"
          >
            關閉
          </button>
        </div>

        {/* Mode Quick Tabs */}
        <div className="flex items-center gap-1 px-2.5 py-1.5 bg-[#19120D] border-b border-[#C8A464]/30 overflow-x-auto shrink-0">
          {(
            [
              { id: 'throne', label: `👑 朝堂${pendingMemorials.length > 0 ? `(${pendingMemorials.length})` : ''}` },
              { id: 'inner_court', label: '🪙 內帑分帳' },
              { id: 'study', label: '📜 御書房' },
              { id: 'bedchamber', label: '🛏️ 寢宮' },
              { id: 'garden', label: '🌸 花園' },
              { id: 'minister', label: '🗣️ 見官' },
            ] as Array<{ id: PalaceDrawerMode; label: string }>
          ).map((t) => {
            const active = drawer.mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSwitchMode(t.id, currentMinister?.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer border transition-colors ${
                  active
                    ? 'bg-[#7C2D12] border-[#FDE047] text-[#FEF3C7]'
                    : 'bg-[#261D15] border-[#C8A464]/30 text-[#D4C09B] hover:text-[#FEF3C7]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-xs">
          {/* ============ THRONE HALL ============ */}
          {drawer.mode === 'throne' && (
            <>
              {/* Regency Authority Lock / One-Tap Reclaim Banner */}
              {isRegentHolding && (
                <div
                  data-testid="palace-regency-lock-banner"
                  className="rounded-xl border-2 border-[#F59E0B] bg-gradient-to-r from-[#5A180D] via-[#451A03] to-[#2C1206] p-3 space-y-2 shadow-lg"
                >
                  <div className="text-[11px] font-bold text-[#FEF08A] leading-relaxed">
                    🏛️ 目前御批權在攝政「<strong>{regency?.regentName ?? '大臣'}</strong>」手上
                    （忠誠 {regency?.regentLoyalty ?? 0}% · 能力 {regency?.regentAbility ?? 0}）
                    <div className="text-[10px] font-normal text-[#FDE68A] mt-0.5">
                      君主在朝堂親按下方按鈕即可立即收回御批權，之後便可親自批准或駁回奏摺。
                    </div>
                  </div>
                  {onReturnFromExpedition && (
                    <button
                      type="button"
                      data-testid="palace-reclaim-authority-btn"
                      onClick={onReturnFromExpedition}
                      className="w-full py-2 rounded-xl bg-[#D97706] hover:bg-[#F59E0B] border border-[#FEF08A] text-[#1C1208] font-bold text-xs shadow cursor-pointer"
                    >
                      👑 回朝收回御批權
                    </button>
                  )}
                </div>
              )}

              {/* Cabinet Brief Card */}
              <div className="rounded-xl border border-[#D4AF37]/45 bg-[#2A1F15] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[#FDE68A]">📋 內閣票擬簡報</div>
                  <button
                    type="button"
                    onClick={() => onCabinetAction('generate_brief')}
                    className="px-2 py-0.5 rounded-md bg-[#78350F] hover:bg-[#92400E] border border-[#FDE047]/60 text-[10px] font-bold text-[#FEF3C7] cursor-pointer"
                  >
                    命宰相擬稿
                  </button>
                </div>
                {brief && !brief.resolved ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[#E9D7B3] leading-relaxed">
                      <span className="text-[#FBBF24] font-bold">{brief.authorName}：</span>
                      {brief.summary}
                    </div>
                    <div className="text-[10px] text-[#CBB38A]">
                      建議：{brief.recommendedAction}（耗金 {brief.totalGoldCost}・糧 {brief.totalFoodCost}）
                    </div>
                    <div className="flex gap-1.5">
                      {(() => {
                        const briefPendingCount = brief.memorialIds.filter((mid) =>
                          pendingMemorials.some((m) => m.id === mid)
                        ).length;
                        return (
                          <button
                            type="button"
                            disabled={briefPendingCount === 0}
                            onClick={() => onCabinetAction('approve_brief')}
                            className="flex-1 py-1.5 rounded-lg bg-[#166534] hover:bg-[#15803D] disabled:opacity-45 disabled:cursor-not-allowed border border-[#86EFAC]/60 text-[#DCFCE7] font-bold text-[11px] cursor-pointer"
                          >
                            {briefPendingCount === 0 ? '無待批奏摺' : `✓ 一鍵準奏 (${briefPendingCount})`}
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => onCabinetAction('reject_brief')}
                        className="flex-1 py-1.5 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#FCA5A5]/60 text-[#FEE2E2] font-bold text-[11px] cursor-pointer"
                      >
                        ✕ 退回重擬
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#B8A482]">
                    目前暫無待批內閣簡報，可命左右宰相彙整今日政務。
                  </div>
                )}
              </div>

              {/* Pending Memorials */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[#FDE68A]">
                    📜 待御批奏摺（{pendingMemorials.length}）
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onDraftMemorial()}
                      className="px-2 py-0.5 rounded-md bg-[#3B2A1A] hover:bg-[#4F3822] border border-[#C8A464]/50 text-[10px] text-[#FDE68A] font-bold cursor-pointer"
                    >
                      ＋ 召呈新奏
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFullFeudal('memorials');
                      }}
                      className="px-2 py-0.5 rounded-md bg-[#261D15] border border-[#C8A464]/35 text-[10px] text-[#CBB38A] cursor-pointer"
                    >
                      全部奏章 →
                    </button>
                  </div>
                </div>

                {pendingMemorials.length === 0 ? (
                  <div className="rounded-xl border border-[#C8A464]/25 bg-[#251C14] p-3 text-center text-[11px] text-[#BFA984]">
                    今日奏摺已悉數批閱完畢，百官靜候聖裁，或可點「召呈新奏」。
                  </div>
                ) : (
                  pendingMemorials.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-[#C8A464]/45 bg-[#2A1F15] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-[#FEF3C7] text-[12px]">{m.title}</div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#4A2511] text-[#FDE68A] shrink-0">
                          {m.status === 'debated' ? '已議' : '待批'}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#CBB38A]">
                        上疏：{m.proposerName} · 耗費 金{m.costGold} / 糧{m.costFood}
                        {m.costWood > 0 ? ` / 木${m.costWood}` : ''}
                      </div>
                      <div className="text-[11px] text-[#E6D5B8] leading-snug">{m.reason}</div>
                      {m.opinions && m.opinions.length > 0 && (
                        <div className="rounded-lg bg-[#1D150F] border border-[#C8A464]/25 px-2 py-1 text-[10px] text-[#D8C4A0] space-y-0.5">
                          {m.opinions.slice(0, 2).map((op, i) => (
                            <div key={i}>
                              <span className="font-bold text-[#FBBF24]">{op.officialName}</span>：
                              {op.summary}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={isRegentHolding}
                          data-testid={`palace-approve-memorial-${m.id}`}
                          onClick={() => onResolveMemorial(m.id, 'approve')}
                          className="flex-1 py-1.5 rounded-lg bg-[#166534] hover:bg-[#15803D] disabled:opacity-45 disabled:cursor-not-allowed border border-[#86EFAC]/55 text-[#DCFCE7] font-bold text-[11px] cursor-pointer"
                        >
                          {isRegentHolding ? '🔒 需收回御批權' : '✓ 準奏'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onConsultMemorial(m.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#3B2A1A] hover:bg-[#4F3822] border border-[#FBBF24]/50 text-[#FEF3C7] font-bold text-[11px] cursor-pointer"
                        >
                          諮議
                        </button>
                        <button
                          type="button"
                          disabled={isRegentHolding}
                          data-testid={`palace-reject-memorial-${m.id}`}
                          onClick={() => onResolveMemorial(m.id, 'reject')}
                          className="flex-1 py-1.5 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] disabled:opacity-45 disabled:cursor-not-allowed border border-[#FCA5A5]/55 text-[#FEE2E2] font-bold text-[11px] cursor-pointer"
                        >
                          {isRegentHolding ? '🔒 攝政代批中' : '✕ 駁回'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Ministers Waiting in Court */}
              {activeMinisters.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-bold text-[#FDE68A]">👥 殿前候旨百官</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {activeMinisters.slice(0, 4).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMinisterId(m.id);
                          onSwitchMode('minister', m.id);
                        }}
                        className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg bg-[#271E15] hover:bg-[#382A1D] border border-[#C8A464]/35 text-left cursor-pointer"
                      >
                        <span className="font-bold text-[#FEF3C7] truncate text-[11px]">{m.name}</span>
                        <span className="text-[10px] text-[#86EFAC] shrink-0">忠{m.loyalty ?? 70}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ============ INNER COURT PRIVATE PURSE (內帑) ============ */}
          {drawer.mode === 'inner_court' && (
            <InnerCourtLedgerCard
              island={island}
              onTransfer={onInnerCourtTransfer}
              onAdjustStaff={onInnerCourtStaff}
            />
          )}

          {/* ============ IMPERIAL STUDY ============ */}
          {drawer.mode === 'study' && (
            <>
              <InnerCourtLedgerCard
                island={island}
                compact
                onTransfer={onInnerCourtTransfer}
                onAdjustStaff={onInnerCourtStaff}
              />
              {/* Treasury Snapshot */}
              <div className="rounded-xl border border-[#D4AF37]/45 bg-[#2A1F15] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[#FDE68A]">💰 國庫物資與歲入總覽（戶部公帑）</div>
                  <span className="text-[10px] text-[#CBB38A]">
                    秩序 {feudal?.order.publicOrder ?? 80}% · 山賊威脅 {bandits?.threatLevel ?? 0}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono-num">
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">黃金</div>
                    <div className="text-[12px] font-bold text-[#FDE047]">{treasury.gold.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">糧食</div>
                    <div className="text-[12px] font-bold text-[#86EFAC]">{treasury.food.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">石材</div>
                    <div className="text-[12px] font-bold text-[#E2E8F0]">{treasury.stone.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">木材</div>
                    <div className="text-[12px] font-bold text-[#FDBA74]">{treasury.wood.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">鐵礦</div>
                    <div className="text-[12px] font-bold text-[#CBD5E1]">{treasury.iron.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-[#1C150F] py-1.5 px-1 border border-[#C8A464]/25">
                    <div className="text-[9px] text-[#CBB38A]">清水</div>
                    <div className="text-[12px] font-bold text-[#7DD3FC]">{treasury.water.toLocaleString()}</div>
                  </div>
                </div>
                {harvest && (
                  <div className="text-[10px] text-[#E6D5B8] bg-[#1D150F] rounded-lg px-2 py-1 border border-[#C8A464]/25">
                    🌾 天候年景：<strong className="text-[#FDE68A]">{harvest.label}</strong>（產出 ×
                    {harvest.yieldMult.toFixed(2)}）— {harvest.description}
                  </div>
                )}
              </div>

              {/* Price Office (平準署) */}
              <div className="rounded-xl border border-[#C8A464]/45 bg-[#2A1F15] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[#FDE68A]">⚖️ 平準署物價调控</div>
                  {priceOffice?.established ? (
                    <span className="text-[10px] text-[#86EFAC]">儲糧 {priceOffice.reserveFood}</span>
                  ) : (
                    <span className="text-[10px] text-[#FCA5A5]">未設立</span>
                  )}
                </div>
                {!priceOffice?.established ? (
                  <button
                    type="button"
                    onClick={() => onPriceOfficeAction('establish')}
                    className="w-full py-1.5 rounded-lg bg-[#78350F] hover:bg-[#92400E] border border-[#FDE047]/60 text-[#FEF3C7] font-bold text-[11px] cursor-pointer"
                  >
                    設立平準署（平抑糧價、儲備賑災）
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPriceOfficeAction('release_grain')}
                      className="py-1.5 rounded-lg bg-[#166534] border border-[#86EFAC]/45 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
                    >
                      放糧平價
                    </button>
                    <button
                      type="button"
                      onClick={() => onPriceOfficeAction('buy_reserve')}
                      className="py-1.5 rounded-lg bg-[#1E3A5F] border border-[#60A5FA]/45 text-[#DBEAFE] text-[10px] font-bold cursor-pointer"
                    >
                      收儲備糧
                    </button>
                    <button
                      type="button"
                      onClick={() => onPriceOfficeAction('toggle_tax_relief')}
                      className="py-1.5 rounded-lg bg-[#6B3B0E] border border-[#FBBF24]/50 text-[#FEF3C7] text-[10px] font-bold cursor-pointer"
                    >
                      {harvest?.taxReliefActive ? '取消減稅賑災' : '開啟減稅賑災'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPriceOfficeAction('crackdown_hoarders')}
                      className="py-1.5 rounded-lg bg-[#7F1D1D] border border-[#FCA5A5]/45 text-[#FEE2E2] text-[10px] font-bold cursor-pointer"
                    >
                      查緝囤戶
                    </button>
                  </div>
                )}
              </div>

              {/* East Depot / Spy Reports */}
              <div className="rounded-xl border border-[#C8A464]/45 bg-[#2A1F15] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[#FDE68A]">🕵️ {spyAgency?.name ?? '東廠'}密報</div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFullFeudal('spy');
                    }}
                    className="text-[10px] text-[#FDE68A] underline cursor-pointer"
                  >
                    進廠司面板 →
                  </button>
                </div>
                {spyAgency?.reports && spyAgency.reports.length > 0 ? (
                  spyAgency.reports
                    .slice(-3)
                    .reverse()
                    .map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg bg-[#1D150F] border border-[#C8A464]/25 px-2 py-1.5 text-[10px] text-[#E6D5B8]"
                      >
                        <div className="flex justify-between font-bold text-[#FBBF24]">
                          <span>
                            第{r.day}天・{r.targetName}
                          </span>
                          <span
                            className={
                              r.reportedFinding === 'treason'
                                ? 'text-[#FCA5A5]'
                                : r.reportedFinding === 'suspicious'
                                  ? 'text-[#FDBA74]'
                                  : 'text-[#86EFAC]'
                            }
                          >
                            {r.reportedFinding === 'treason'
                              ? '疑涉謀逆'
                              : r.reportedFinding === 'suspicious'
                                ? '行跡可疑'
                                : '尚屬忠誠'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[#CBB38A]">{r.detail}</div>
                      </div>
                    ))
                ) : (
                  <div className="text-[10px] text-[#B8A482]">
                    目前暫無最新密報；可召見大臣直接試探或赴廠司派員暗訪。
                  </div>
                )}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullFeudal('market');
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-[#3B2A1A] border border-[#C8A464]/45 text-[#FDE68A] text-[11px] font-bold cursor-pointer"
                >
                  開完整市集
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullFeudal('empire');
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-[#3B2A1A] border border-[#C8A464]/45 text-[#FDE68A] text-[11px] font-bold cursor-pointer"
                >
                  六部與疆域
                </button>
              </div>
            </>
          )}

          {/* ============ BEDCHAMBER ============ */}
          {drawer.mode === 'bedchamber' && (
            <>
              <div className="rounded-xl border border-[#D4AF37]/45 bg-[#2A1F15] p-3 space-y-2.5 text-center">
                <div className="text-2xl">🛏️</div>
                <div className="text-[12px] font-bold text-[#FEF3C7]">乾清龍榻・宮內禁衛森嚴</div>
                <div className="text-[11px] text-[#CBB38A]">
                  休養可回復體力與心神，安心迎接明日朝會。
                </div>
                <button
                  type="button"
                  data-testid="palace-rest-btn"
                  onClick={onRest}
                  className="w-full py-2 rounded-xl bg-[#9D174D] hover:bg-[#BE185D] border border-[#F9A8D4]/65 text-[#FFF1F2] font-bold text-xs cursor-pointer"
                >
                  🌙 聖躬歇息（回復生命／精神）
                </button>
              </div>

              <div className="rounded-xl border border-[#C8A464]/40 bg-[#2A1F15] p-2.5 space-y-1.5">
                <div className="font-bold text-[#FDE68A]">📊 今日政務與人口結算</div>
                {popReport ? (
                  <div className="space-y-1 text-[11px] text-[#E6D5B8]">
                    <div>{popReport.summary}</div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-num text-[#CBB38A] pt-1">
                      <div>產糧：+{popReport.dailyGrainProduced}</div>
                      <div>需糧：-{popReport.dailyGrainDemand}</div>
                      <div>軍糧：-{popReport.militaryRationDemand}</div>
                      <div>均民心：{popReport.avgMood}%</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#B8A482]">待今日結算後更新人口報告。</div>
                )}
              </div>

              {recentLedger.length > 0 && (
                <div className="rounded-xl border border-[#C8A464]/35 bg-[#261D15] p-2.5 space-y-1">
                  <div className="font-bold text-[#FDE68A] text-[11px]">最近國庫帳目</div>
                  {recentLedger.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 text-[10px] border-b border-[#C8A464]/15 last:border-b-0 py-0.5"
                    >
                      <span className="text-[#D7C098] truncate">
                        D{entry.day}・{entry.note}
                      </span>
                      <span
                        className={`font-mono-num shrink-0 ${
                          entry.type === 'income' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        {entry.type === 'income' ? '+' : '-'}
                        {entry.gold}金
                        {entry.food > 0 ? ` ${entry.food}糧` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* ============ IMPERIAL GARDEN ============ */}
          {drawer.mode === 'garden' && (
            <>
              <div className="rounded-xl border border-[#86EFAC]/45 bg-[#1D281D] p-3 space-y-2 text-center">
                <div className="text-2xl">🍵🌸</div>
                <div className="text-[12px] font-bold text-[#DCFCE7]">御花園錦鯉池・飲茶亭</div>
                <div className="text-[11px] text-[#BBF7D0]">
                  桃花夾道、錦鯉戲蓮，宜在此品茗紓壓，或召見大臣輕鬆談心。
                </div>
                <button
                  type="button"
                  onClick={onRest}
                  className="w-full py-2 rounded-xl bg-[#166534] hover:bg-[#15803D] border border-[#86EFAC]/65 text-[#F0FDF4] font-bold text-xs cursor-pointer"
                >
                  🍵 品茗賞花（休養精神）
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-[#FDE68A]">👥 花園漫步／在宮朝臣</div>
                {activeMinisters.length === 0 ? (
                  <div className="text-[11px] text-[#B8A482]">目前尚無在職大臣。</div>
                ) : (
                  <div className="space-y-1.5">
                    {activeMinisters.slice(0, 6).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMinisterId(m.id);
                          onSwitchMode('minister', m.id);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#271F16] hover:bg-[#362B1D] border border-[#C8A464]/35 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#FEF3C7] text-[12px]">
                            {m.name} <span className="text-[10px] text-[#CBB38A] font-normal">({m.title})</span>
                          </div>
                          <div className="text-[10px] text-[#B8A482]">
                            忠誠 {m.loyalty ?? 70}% · 信任 {m.trust ?? 65}% · 健康 {m.health ?? 90}%
                          </div>
                        </div>
                        <span className="text-[11px] text-[#FDE68A] shrink-0">閒話 →</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ============ DIRECT MINISTER DIALOGUE ============ */}
          {drawer.mode === 'minister' && (
            <>
              {activeMinisters.length === 0 ? (
                <div className="text-center py-6 text-[#B8A482]">目前尚無可召見的在職大臣。</div>
              ) : (
                <>
                  {/* Quick switch among ministers */}
                  <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {hired.slice(0, 8).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMinisterId(m.id);
                          onSwitchMode('minister', m.id);
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer border ${
                          currentMinister?.id === m.id
                            ? 'bg-[#78350F] border-[#FDE047] text-[#FEF3C7]'
                            : 'bg-[#261D15] border-[#C8A464]/30 text-[#CBB38A]'
                        }`}
                      >
                        {m.arrested ? '🔒' : ''}
                        {m.name}
                      </button>
                    ))}
                  </div>

                  {currentMinister && (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-[#D4AF37]/45 bg-[#2A1F15] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold text-[#FEF3C7] text-sm">
                            {currentMinister.name}
                            <span className="ml-1.5 text-[10px] font-normal text-[#FBBF24]">
                              {currentMinister.title}
                            </span>
                          </div>
                          {currentMinister.arrested && (
                            <span className="px-1.5 py-0.5 rounded bg-[#7F1D1D] text-[#FEE2E2] text-[10px] font-bold">
                              羈押中
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-mono-num">
                          <div className="rounded bg-[#1C150F] py-1">
                            忠誠 <strong className="text-[#86EFAC]">{currentMinister.loyalty ?? 70}</strong>
                          </div>
                          <div className="rounded bg-[#1C150F] py-1">
                            信任 <strong className="text-[#7DD3FC]">{currentMinister.trust ?? 65}</strong>
                          </div>
                          <div className="rounded bg-[#1C150F] py-1">
                            權勢 <strong className="text-[#FDBA74]">{currentMinister.privatePower ?? 15}</strong>
                          </div>
                          <div className="rounded bg-[#1C150F] py-1">
                            疑點 <strong className="text-[#FCA5A5]">{currentMinister.suspicionLevel ?? 0}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Dialogue Input + Quick Intent Buttons */}
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={customPrompt}
                          onChange={(e) => setCustomPrompt(e.target.value)}
                          placeholder="輸入御問內容（可留白直接點下方語氣）"
                          className="w-full px-3 py-1.5 rounded-lg bg-[#16100B] border border-[#C8A464]/45 text-[#FEF3C7] placeholder-[#8E7A5B] text-[11px] focus:outline-none focus:border-[#FDE047]"
                        />
                        <div className="grid grid-cols-5 gap-1">
                          {QUICK_INTENTS.map((qi) => (
                            <button
                              key={qi.id}
                              type="button"
                              onClick={() => handleSendDialogue(qi.id)}
                              className={`py-1.5 rounded-lg border font-bold text-[10px] cursor-pointer ${qi.color}`}
                            >
                              {qi.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Recent Dialogue History */}
                      <div className="rounded-xl border border-[#C8A464]/35 bg-[#1B140E] p-2.5 space-y-2 max-h-56 overflow-y-auto">
                        <div className="text-[10px] font-bold text-[#FDE68A]">最近面聖對答</div>
                        {currentMinister.dialogueLogs && currentMinister.dialogueLogs.length > 0 ? (
                          currentMinister.dialogueLogs
                            .slice(0, 4)
                            .map((log, i) => {
                              const suggestion =
                                log.suggestion ?? inferSuggestionFromDialogueLog(log, currentMinister);
                              return (
                                <div
                                  key={log.id || `${log.day}-${i}`}
                                  className="text-[10px] border-b border-[#C8A464]/15 last:border-b-0 pb-2 space-y-1"
                                >
                                  <div className="text-[#FDE68A]">D{log.day} 聖諭：{log.playerPrompt}</div>
                                  <div className="text-[#E6D5B8]">回奏：{log.reply}</div>
                                  {suggestion && !log.approved && onApproveMinisterSuggestion && (
                                    <div className="rounded-lg border border-[#F59E0B]/45 bg-[#2A1D11] p-2 space-y-1 mt-1">
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="space-y-0.5 min-w-0">
                                          <div className="text-[10px] font-bold text-[#FDE047]">
                                            建言政令：{suggestion.title}
                                          </div>
                                          <div className="text-[9.5px] text-[#E6D5B8] leading-snug">
                                            {suggestion.effectSummary}
                                          </div>
                                          <div className="text-[9px] text-[#D2BE9B]">
                                            生效時機：{suggestion.timingLabel}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          data-testid={`approve-suggestion-btn-${i}`}
                                          disabled={!!currentMinister.arrested}
                                          onClick={() =>
                                            onApproveMinisterSuggestion(currentMinister.id, i, log.id)
                                          }
                                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#166534] hover:bg-[#15803D] disabled:opacity-45 border border-[#86EFAC]/60 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
                                        >
                                          準其施行
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                  {log.approved && (
                                    <div
                                      data-testid={`suggestion-approved-${i}`}
                                      className="rounded-lg border border-[#4ADE80]/45 bg-[#10281B] px-2 py-1.5 space-y-0.5 mt-1"
                                    >
                                      <div className="text-[10px] font-bold text-[#86EFAC]">
                                        ✅ 已準奏施行（第 {log.approvedDay ?? log.day} 日 · 執行：{log.executedBy || currentMinister.name}）
                                      </div>
                                      {log.executionNote && (
                                        <div className="text-[9.5px] text-[#DCFCE7] leading-snug">
                                          實效：{log.executionNote}
                                        </div>
                                      )}
                                      {log.effectTiming && (
                                        <div className="text-[9px] text-[#A7F3D0]">
                                          時效：{log.effectTiming}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                        ) : (
                          <div className="text-[10px] text-[#9E8A6A]">尚未與此臣面談。</div>
                        )}
                      </div>

                      {/* Investigate / Disciplinary Actions */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInvestigateMinister(currentMinister.id)}
                          className="py-1.5 rounded-lg bg-[#3B2A1A] border border-[#FBBF24]/50 text-[#FEF3C7] text-[10px] font-bold cursor-pointer"
                        >
                          🕵️ 密查
                        </button>
                        <button
                          type="button"
                          onClick={() => onMinisterAction(currentMinister.id, 'strip_power')}
                          className="py-1.5 rounded-lg bg-[#6B3B0E] border border-[#FB923C]/50 text-[#FFEDD5] text-[10px] font-bold cursor-pointer"
                        >
                          削權
                        </button>
                        {currentMinister.arrested ? (
                          <button
                            type="button"
                            onClick={() => onMinisterAction(currentMinister.id, 'pardon')}
                            className="py-1.5 rounded-lg bg-[#166534] border border-[#86EFAC]/55 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
                          >
                            釋放復職
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onMinisterAction(currentMinister.id, 'arrest')}
                            className="py-1.5 rounded-lg bg-[#7F1D1D] border border-[#FCA5A5]/55 text-[#FEE2E2] text-[10px] font-bold cursor-pointer"
                          >
                            拿問收押
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

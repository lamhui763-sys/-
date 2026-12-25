import React, { useState } from 'react';
import {
  CHANCELLOR_DUTY_LABELS,
  ensureGovernanceExtensions,
  getUnifiedMinisterAbility,
  inferSuggestionFromDialogueLog,
  MARKET_LABELS_ZH,
  PERSONALITY_LABELS_ZH,
} from '../shared/governance';
import { ensureFeudalState } from '../shared/feudal';
import { ensureTalentMarket } from '../shared/talent';
import type { ChancellorDuty, IslandState, MarketItemKey } from '../shared/types';

export interface GovernanceCallbacks {
  onSuppressBandits?: (unitsCommitted?: number) => void;
  onPriceOfficeAction?: (action: 'establish' | 'release_grain' | 'buy_reserve' | 'crackdown_hoarders' | 'toggle_tax_relief') => void;
  onCabinetAssign?: (side: 'left' | 'right', talentId: string | null, duty: ChancellorDuty) => void;
  onCabinetAction?: (action: 'generate_brief' | 'approve_brief' | 'reject_brief') => void;
  onSpyAgencyAction?: (action: 'establish' | 'set_director' | 'adjust_agents' | 'dissolve', name?: string, directorTalentId?: string | null, delta?: number) => void;
  onInvestigateMinister?: (targetTalentId: string) => void;
  onTalkToMinister?: (targetTalentId: string, intent: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe', promptText?: string) => void;
  onApproveMinisterSuggestion?: (targetTalentId: string, logIndex: number, logId?: string) => void;
  onMinisterAction?: (targetTalentId: string, action: 'arrest' | 'pardon' | 'strip_power' | 'execute') => void;
  onResolveAccusation?: (accusationId: string, decision: 'arrest_target' | 'investigate' | 'punish_accuser' | 'dismiss') => void;
  onMarketTrade?: (item: MarketItemKey, side: 'buy' | 'sell', amount: number) => void;
}

const DUTIES: ChancellorDuty[] = ['civil', 'military', 'domestic', 'diplomacy'];

export const CabinetAndPriceView: React.FC<{ island: IslandState } & GovernanceCallbacks> = ({
  island,
  onSuppressBandits,
  onPriceOfficeAction,
  onCabinetAssign,
  onCabinetAction,
  onMarketTrade,
}) => {
  const [tradeQty, setTradeQty] = useState<number>(100);
  const feudal = ensureFeudalState(island);
  ensureGovernanceExtensions(island, feudal);
  const market = ensureTalentMarket(island);
  const cab = feudal.cabinet!;
  const po = feudal.priceOffice!;
  const bandits = feudal.bandits!;
  const harvest = feudal.harvest!;
  const caravans = feudal.caravans ?? [];

  return (
    <div className="space-y-3" data-testid="cabinet-price-view">
      {/* Harvest & Weather Banner */}
      <div className="rounded-xl bg-[#1A1512] border border-[#F59E0B]/40 p-3 space-y-1 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#FDE047]">
            🌦️ 當日農情：{harvest.label}（產糧 {Math.round(harvest.yieldMult * 100)}%）
            {feudal.plague?.active && <span className="ml-2 text-[#FCA5A5]">· 😷 {feudal.plague.label} ({feudal.plague.daysLeft}日)</span>}
          </div>
          {onPriceOfficeAction && (
            <button
              type="button"
              data-testid="toggle-tax-relief-btn"
              onClick={() => onPriceOfficeAction('toggle_tax_relief')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                harvest.taxReliefActive ? 'bg-[#166534] text-[#DCFCE7]' : 'bg-[#78350F] text-[#FEF3C7]'
              }`}
            >
              {harvest.taxReliefActive ? '✓ 已施行災年減賦' : '頒布災年減賦(半稅)'}
            </button>
          )}
        </div>
        <div className="text-[11px] text-[#D2BE9B]">{harvest.description}</div>
      </div>

      {/* Left & Right Chancellors Cabinet */}
      <div className="rounded-xl bg-[#1A1512] border border-[#C8A464]/35 p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-[#FDE68A]">🏛️ 內閣左右宰相（彙整六部奏摺）</div>
          {onCabinetAction && (
            <button
              type="button"
              data-testid="cabinet-generate-brief-btn"
              onClick={() => onCabinetAction('generate_brief')}
              className="px-2.5 py-1 rounded-lg bg-[#B45309] hover:bg-[#D97706] text-[#FEF3C7] font-bold cursor-pointer"
            >
              呈遞總簡報
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(['left', 'right'] as const).map((side) => {
            const currentId = side === 'left' ? cab.leftChancellorId : cab.rightChancellorId;
            const currentDuty = side === 'left' ? cab.leftDuty : cab.rightDuty;
            return (
              <div key={side} className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2 space-y-1.5">
                <div className="font-bold text-[#FDE68A]">{side === 'left' ? '左相' : '右相'}</div>
                <select
                  value={currentId ?? ''}
                  onChange={(e) => onCabinetAssign?.(side, e.target.value || null, currentDuty)}
                  className="w-full rounded bg-[#1F1814] border border-[#D9C7A3]/25 px-2 py-1 text-[#EFE3C8]"
                >
                  <option value="">（暫缺）</option>
                  {market.hired.filter((t) => !t.arrested).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（能{getUnifiedMinisterAbility(t).overall} · 忠{t.loyalty ?? 70}）
                    </option>
                  ))}
                </select>
                <select
                  value={currentDuty}
                  onChange={(e) => onCabinetAssign?.(side, currentId, e.target.value as ChancellorDuty)}
                  className="w-full rounded bg-[#1F1814] border border-[#D9C7A3]/25 px-2 py-1 text-[#C4B28F]"
                >
                  {DUTIES.map((d) => (
                    <option key={d} value={d}>職責：{CHANCELLOR_DUTY_LABELS[d]}</option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>

        {cab.currentBrief && (
          <div className="rounded-lg bg-[#2A2013] border border-[#F59E0B]/50 p-2.5 space-y-1.5">
            <div className="flex justify-between font-bold text-[#FDE047]">
              <span>📝 {cab.currentBrief.authorName} 簡報</span>
              <span>估耗 {cab.currentBrief.totalGoldCost}金 / {cab.currentBrief.totalFoodCost}糧</span>
            </div>
            <div className="text-[#EFE3C8]">{cab.currentBrief.summary}</div>
            <div className="text-[11px] text-[#FDE68A]">{cab.currentBrief.recommendedAction}</div>
            {onCabinetAction && (() => {
              const briefPendingCount = cab.currentBrief!.memorialIds.filter((mid) => {
                const mm = (feudal.government?.memorials ?? []).find((m) => m.id === mid);
                return mm && (mm.status === 'pending' || mm.status === 'debated');
              }).length;
              return (
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="cabinet-approve-brief-btn"
                    disabled={briefPendingCount === 0}
                    onClick={() => onCabinetAction('approve_brief')}
                    className="px-3 py-1 rounded-lg bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
                  >
                    {briefPendingCount === 0 ? '無待批奏摺' : `一鍵準奏 (${briefPendingCount})`}
                  </button>
                  <button
                    type="button"
                    data-testid="cabinet-reject-brief-btn"
                    onClick={() => onCabinetAction('reject_brief')}
                    className="px-3 py-1 rounded-lg bg-[#991B1B] text-white font-bold cursor-pointer"
                  >
                    駁回重擬
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Price Stabilization Office (平準署 / 市舶司) */}
      <div className="rounded-xl bg-[#1A1512] border border-[#38BDF8]/35 p-3 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#7DD3FC]">⚖️ 市舶司・平準署（常平倉糧 {po.reserveFood}・石儲 {po.reserveStone}）</div>
          <span className="text-[10px] text-[#BAE6FD]">第 {po.lastReportDay} 日物價報告</span>
        </div>
        <div className="text-[11px] text-[#C4B28F]">{po.interventionNote}</div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {po.lastReport.map((entry) => (
            <div key={entry.key} className="rounded bg-[#120E0D] border border-[#D9C7A3]/15 px-2.5 py-1.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-[#EFE3C8]">
                  {entry.label} <span className="font-mono-num text-[#FDE047]">{entry.price.toFixed(3)}</span>
                  <span className={`ml-1 text-[10px] ${entry.changePct > 0 ? 'text-[#FCA5A5]' : entry.changePct < 0 ? 'text-[#86EFAC]' : 'text-[#94A3B8]'}`}>
                    {entry.changePct > 0 ? `+${entry.changePct}%` : `${entry.changePct}%`}
                  </span>
                </div>
                <div className="text-[10px] text-[#C4B28F] truncate">{entry.reason}</div>
              </div>
              {onMarketTrade && (
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => onMarketTrade(entry.key, 'sell', tradeQty)} className="px-1.5 py-1 rounded bg-[#166534] text-white text-[10px] font-bold cursor-pointer">賣</button>
                  <button type="button" onClick={() => onMarketTrade(entry.key, 'buy', tradeQty)} className="px-1.5 py-1 rounded bg-[#1D4ED8] text-white text-[10px] font-bold cursor-pointer">買</button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Flexible Trade Quantities */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#D2BE9B]">交易批量：</span>
          {[50, 100, 250, 500, 1000].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setTradeQty(q)}
              className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                tradeQty === q ? 'bg-[#0284C7] text-white' : 'bg-[#120E0D] text-[#C4B28F]'
              }`}
            >
              {q}
            </button>
          ))}
        </div>

        {onPriceOfficeAction && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" data-testid="po-release-grain-btn" onClick={() => onPriceOfficeAction('release_grain')} className="px-2.5 py-1.5 rounded-lg bg-[#0E7490] text-white font-bold cursor-pointer">
              開平準倉放糧(600)
            </button>
            <button type="button" data-testid="po-buy-reserve-btn" onClick={() => onPriceOfficeAction('buy_reserve')} className="px-2.5 py-1.5 rounded-lg bg-[#1E40AF] text-white font-bold cursor-pointer">
              收儲糧石(4金得120石)
            </button>
            <button type="button" data-testid="po-crackdown-btn" onClick={() => onPriceOfficeAction('crackdown_hoarders')} className="px-2.5 py-1.5 rounded-lg bg-[#7C2D12] text-[#FFEDD5] font-bold cursor-pointer">
              嚴打囤積奸商(+5金)
            </button>
          </div>
        )}
      </div>

      {/* Inter-city Trade Caravans & Mountain Bandits */}
      <div className="rounded-xl bg-[#1A1512] border border-[#EF4444]/35 p-3 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#FCA5A5]">
            🐪 州際商隊與山賊 · 山賊威脅 {bandits.threatLevel}%（已刧 {bandits.raidedGoldTotal} 金）
          </div>
          {onSuppressBandits && (
            <button
              type="button"
              data-testid="suppress-bandits-btn"
              onClick={() => onSuppressBandits(3)}
              className="px-2.5 py-1 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-[#FEE2E2] font-bold cursor-pointer"
            >
              派兵 3 隊剿匪
            </button>
          )}
        </div>
        {caravans.length === 0 ? (
          <div className="text-[11px] text-[#C4B28F]">目前暫無商隊在途（每日結算將自皇城派出商隊前往已建州城）。</div>
        ) : (
          <div className="space-y-1">
            {caravans.map((cv) => (
              <div key={cv.id} className="rounded bg-[#120E0D] px-2.5 py-1.5 flex justify-between text-[11px]">
                <span className="text-[#EFE3C8]">
                  🐪 {cv.fromName} → {cv.toName}（{cv.amount} {MARKET_LABELS_ZH[cv.goodsKey]}，估 {cv.valueGold}金）
                </span>
                <span className="text-[#FDE047] font-mono-num">{cv.progress}%</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const MinistersAndSpyView: React.FC<{ island: IslandState } & GovernanceCallbacks> = ({
  island,
  onSpyAgencyAction,
  onInvestigateMinister,
  onTalkToMinister,
  onApproveMinisterSuggestion,
  onMinisterAction,
  onResolveAccusation,
}) => {
  const [selectedId, setSelectedId] = useState<string>('');
  const [customPrompt, setCustomPrompt] = useState<string>('');
  const [agencyName, setAgencyName] = useState<string>('東廠緝事衙門');

  const feudal = ensureFeudalState(island);
  ensureGovernanceExtensions(island, feudal);
  const market = ensureTalentMarket(island);
  const spy = feudal.spyAgency!;
  const openAccusations = (feudal.accusations ?? []).filter((a) => !a.resolved);
  const activeRebs = (feudal.ministerRebellions ?? []).filter((r) => r.active);
  const activeMinister = market.hired.find((t) => t.id === selectedId) ?? market.hired[0];

  return (
    <div className="space-y-3" data-testid="ministers-spy-view">
      {/* Active Minister Rebellions */}
      {activeRebs.map((reb) => (
        <div key={reb.id} className="rounded-xl bg-[#450A0A] border border-[#EF4444] p-3 text-xs space-y-1">
          <div className="font-bold text-[#FECACA]">🔥 大臣謀反圍城：{reb.leaderName}（{reb.cityName}）</div>
          <div className="text-[#FEE2E2]">{reb.reason}（叛軍戰力 {reb.rebelPower} vs 朝廷 {reb.loyalPower}）</div>
          {(reb.signs?.length ?? 0) > 0 && (
            <div className="text-[11px] text-[#FDBA74]">爆發前兆：{reb.signs!.join('、')}</div>
          )}
          {(reb.defectorNames?.length ?? 0) > 0 && (
            <div className="text-[11px] text-[#FCA5A5]">倒戈將領：{reb.defectorNames!.join('、')}</div>
          )}
          <div className="text-[11px] text-[#FDE68A]">
            平叛建議：{reb.recommendedGenerals ?? 2} 名忠臣將領 · {reb.recommendedTroops ?? 20} 隊兵力 · {reb.recommendedGold ?? 350} 金 / {reb.recommendedFood ?? 1500} 糧（請入皇宮「防禦／試演」親征迎戰！）
          </div>
        </div>
      ))}

      {/* Pending Accusations (True vs Slander) */}
      {openAccusations.length > 0 && (
        <div className="rounded-xl bg-[#1A1512] border border-[#F59E0B]/45 p-3 space-y-2 text-xs">
          <div className="font-bold text-[#FDE047]">⚖️ 朝臣彈劾舉報（真偽待斷，誤信恐傷忠良）</div>
          {openAccusations.map((acc) => (
            <div key={acc.id} className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2 space-y-1.5">
              <div className="text-[#EFE3C8]">
                「<strong>{acc.accuserName}</strong>」彈劾「<strong>{acc.targetName}</strong>」：{acc.charge}
              </div>
              {onResolveAccusation && (
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => onResolveAccusation(acc.id, 'arrest_target')} className="px-2 py-1 rounded bg-[#991B1B] text-white text-[11px] font-bold cursor-pointer">拿辦被劾者</button>
                  {spy.established && (
                    <button type="button" onClick={() => onResolveAccusation(acc.id, 'investigate')} className="px-2 py-1 rounded bg-[#0E7490] text-white text-[11px] font-bold cursor-pointer">密探複查</button>
                  )}
                  <button type="button" onClick={() => onResolveAccusation(acc.id, 'punish_accuser')} className="px-2 py-1 rounded bg-[#78350F] text-[#FEF3C7] text-[11px] font-bold cursor-pointer">斥責誣告</button>
                  <button type="button" onClick={() => onResolveAccusation(acc.id, 'dismiss')} className="px-2 py-1 rounded bg-[#334155] text-white text-[11px] font-bold cursor-pointer">留中擱置</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* East Depot Secret Spy Agency */}
      <div className="rounded-xl bg-[#161922] border border-[#818CF8]/40 p-3 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#C7D2FE]">👁️ {spy.name}（{spy.established ? `運作中・番子 ${spy.agentCount} 人・濫權度 ${spy.abuseLevel}%` : '尚未設立'}）</div>
          {spy.established && onSpyAgencyAction && (
            <button type="button" onClick={() => onSpyAgencyAction('dissolve')} className="px-2 py-1 rounded bg-[#334155] text-white text-[11px] cursor-pointer">裁撤衙門</button>
          )}
        </div>
        {!spy.established ? (
          <div className="flex flex-wrap gap-2 items-center">
            <input
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              className="rounded bg-[#0F1218] border border-[#818CF8]/40 px-2 py-1 text-[#EFE3C8] text-xs"
              placeholder="衙門名稱"
            />
            {onSpyAgencyAction && (
              <button
                type="button"
                data-testid="establish-spy-agency-btn"
                onClick={() => onSpyAgencyAction('establish', agencyName, market.hired[0]?.id ?? null)}
                className="px-3 py-1 rounded-lg bg-[#4338CA] text-white font-bold cursor-pointer"
              >
                設立東廠密探（4金）
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#CBD5E1]">提督：</span>
              <select
                value={spy.directorTalentId ?? ''}
                onChange={(e) => onSpyAgencyAction?.('set_director', undefined, e.target.value || null)}
                className="rounded bg-[#0F1218] border border-[#818CF8]/30 px-2 py-1 text-[#EFE3C8]"
              >
                <option value="">（無）</option>
                {market.hired.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}（能{getUnifiedMinisterAbility(t).overall}）</option>
                ))}
              </select>
              <button type="button" onClick={() => onSpyAgencyAction?.('adjust_agents', undefined, undefined, 2)} className="px-2 py-1 rounded bg-[#312E81] text-white cursor-pointer">增番子+2</button>
              <button type="button" onClick={() => onSpyAgencyAction?.('adjust_agents', undefined, undefined, -2)} className="px-2 py-1 rounded bg-[#1E293B] text-white cursor-pointer">縮編抑權-2</button>
            </div>
            {spy.reports.length > 0 && (
              <div className="space-y-1 max-h-28 overflow-y-auto custom-scroll">
                {spy.reports.slice(0, 4).map((rep) => (
                  <div key={rep.id} className="rounded bg-[#0F1218] border border-[#818CF8]/25 px-2 py-1 text-[11px] text-[#E0E7FF]">
                    D{rep.day} · {rep.detail}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Minister AI List + Direct Dialogue */}
      <div className="rounded-xl bg-[#1A1512] border border-[#C8A464]/35 p-3 space-y-2.5 text-xs">
        <div className="font-bold text-[#FDE68A]">🗣️ 百官 AI 與直接召見對話（{market.hired.length} 位）</div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {market.hired.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedId(t.id)}
              className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap font-bold cursor-pointer ${
                activeMinister?.id === t.id ? 'bg-[#B45309] text-[#FEF3C7]' : 'bg-[#120E0D] text-[#D2BE9B]'
              }`}
            >
              {t.arrested ? '⛓️' : ''}{t.name}
            </button>
          ))}
        </div>

        {activeMinister && (
          <div className="rounded-lg bg-[#120E0D] border border-[#D9C7A3]/20 p-2.5 space-y-2">
            <div className="flex flex-wrap justify-between gap-1">
              <span className="font-bold text-[#FDE047]">
                {activeMinister.name}（{activeMinister.age ?? 40}歲 · 健康{activeMinister.health ?? 90}% · 性格：{PERSONALITY_LABELS_ZH[activeMinister.personality ?? 'upright']}）
              </span>
              <span className="text-[#BAE6FD]">
                能力 {getUnifiedMinisterAbility(activeMinister).overall} · 忠誠 {activeMinister.loyalty ?? 70}% · 野心 {activeMinister.ambition ?? 40} · 勢力 {activeMinister.privatePower ?? 10}
              </span>
            </div>
            {(activeMinister.rumorSigns?.length ?? 0) > 0 && (
              <div className="text-[11px] text-[#FCA5A5]">
                ⚠️ 坊間風聞：{activeMinister.rumorSigns?.join('、')}
              </div>
            )}

            {/* Direct Dialogue Controls */}
            {onTalkToMinister && (
              <div className="space-y-1.5">
                <input
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  placeholder="輸入你想詢問／交代的話（選填）"
                  className="w-full rounded bg-[#1F1814] border border-[#D9C7A3]/25 px-2 py-1 text-[#EFE3C8] text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['ask_advice', '問政建言'],
                    ['assign_duty', '託付要務'],
                    ['appease', '溫言安撫'],
                    ['warn', '嚴詞敲打'],
                    ['probe', '暗中試探'],
                  ] as const).map(([intent, label]) => (
                    <button
                      key={intent}
                      type="button"
                      data-testid={`talk-${intent}-btn`}
                      onClick={() => {
                        onTalkToMinister(activeMinister.id, intent, customPrompt);
                        setCustomPrompt('');
                      }}
                      className="px-2 py-1 rounded bg-[#355E72] hover:bg-[#41728A] text-white text-[11px] font-bold cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Dialogue History */}
            {(activeMinister.dialogueLogs?.length ?? 0) > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scroll pt-1">
                {activeMinister.dialogueLogs!.slice(0, 3).map((lg, i) => {
                  const suggestion =
                    lg.suggestion ?? inferSuggestionFromDialogueLog(lg, activeMinister);
                  return (
                    <div key={lg.id || `${lg.day}-${i}`} className="rounded bg-[#1B140F] px-2 py-1.5 text-[11px] text-[#EFE3C8] space-y-1">
                      <div>
                        D{lg.day} <strong>{activeMinister.name}</strong>：{lg.reply}
                      </div>
                      {suggestion && !lg.approved && onApproveMinisterSuggestion && (
                        <div className="flex items-start justify-between gap-2 rounded bg-[#2A1D11] border border-[#F59E0B]/40 px-2 py-1">
                          <div className="text-[10px] text-[#FDE68A] leading-snug">
                            <div className="font-bold">{suggestion.title}</div>
                            <div className="text-[#E6D5B8]">{suggestion.effectSummary}</div>
                          </div>
                          <button
                            type="button"
                            disabled={!!activeMinister.arrested}
                            onClick={() => onApproveMinisterSuggestion(activeMinister.id, i, lg.id)}
                            className="shrink-0 px-2 py-1 rounded bg-[#166534] hover:bg-[#15803D] disabled:opacity-45 border border-[#86EFAC]/55 text-[#DCFCE7] text-[10px] font-bold cursor-pointer"
                          >
                            準其施行
                          </button>
                        </div>
                      )}
                      {lg.approved && (
                        <div className="rounded bg-[#10281B] border border-[#4ADE80]/40 px-2 py-1 text-[10px] text-[#86EFAC]">
                          ✅ 已準奏（D{lg.approvedDay ?? lg.day} · 執行：{lg.executedBy || activeMinister.name}）
                          {lg.executionNote ? ` · ${lg.executionNote}` : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Spy Investigation & Disciplinary Actions */}
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#D9C7A3]/15">
              {spy.established && onInvestigateMinister && (
                <button
                  type="button"
                  data-testid="investigate-minister-btn"
                  onClick={() => onInvestigateMinister(activeMinister.id)}
                  className="px-2 py-1 rounded bg-[#4338CA] text-white text-[11px] font-bold cursor-pointer"
                >
                  🕵️ 密探調查(2金)
                </button>
              )}
              {onMinisterAction && (
                <>
                  {activeMinister.arrested ? (
                    <button type="button" onClick={() => onMinisterAction(activeMinister.id, 'pardon')} className="px-2 py-1 rounded bg-[#166534] text-white text-[11px] font-bold cursor-pointer">赦免復出</button>
                  ) : (
                    <button type="button" onClick={() => onMinisterAction(activeMinister.id, 'arrest')} className="px-2 py-1 rounded bg-[#78350F] text-[#FEF3C7] text-[11px] font-bold cursor-pointer">逮捕羈押</button>
                  )}
                  <button type="button" onClick={() => onMinisterAction(activeMinister.id, 'strip_power')} className="px-2 py-1 rounded bg-[#475569] text-white text-[11px] font-bold cursor-pointer">削奪兵權</button>
                  <button type="button" onClick={() => onMinisterAction(activeMinister.id, 'execute')} className="px-2 py-1 rounded bg-[#7F1D1D] text-[#FECACA] text-[11px] font-bold cursor-pointer">處決</button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

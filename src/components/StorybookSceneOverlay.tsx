import React, { useState } from 'react';
import { useDraggableOffset } from '../hooks/useDraggableOffset';
import {
  STORYBOOK_CITIES,
  STORYBOOK_WORLD_H,
  STORYBOOK_WORLD_W,
  type InteriorInteractable,
  type PlayableCityId,
  type StorybookCityDef,
  type StorybookTerrainInfo,
} from '../game/storybookMap';
import {
  PALACE_ROOM_SPEC_MAP,
  PALACE_ROOM_SPECS,
  type PalaceRoomId,
} from '../game/palaceLayout';

export type PlayableFeudalScene = 'world' | 'city' | 'palace' | 'classic';

interface StorybookSceneOverlayProps {
  scene: PlayableFeudalScene;
  activeCity: StorybookCityDef;
  terrain: StorybookTerrainInfo;
  playerPos: { x: number; y: number };
  nearbyCity: StorybookCityDef | null;
  activeInteractable: InteriorInteractable | null;
  palaceRoomName: string | null;
  palaceRoomId?: PalaceRoomId;
  palaceViewMode?: 'map' | 'detail' | '3d';
  palaceZoomMode?: 'walk' | 'overview';
  onTogglePalaceZoom?: () => void;
  onEnterRoomDetail?: (roomId: PalaceRoomId) => void;
  onEnterRoom3D?: (roomId: 'throne' | 'bedchamber') => void;
  onExitRoomDetail?: () => void;
  palacePendingCount?: number;
  palaceTreasuryGold?: number;
  palaceTreasuryFood?: number;
  palaceInnerGold?: number;
  palaceInnerFood?: number;
  palaceImageStatus?: 'loading' | 'loaded' | 'error';
  palaceBlockedHint?: string | null;
  palaceCombatActive?: boolean;
  palaceCombatDefenders?: number;
  palaceCombatAttackers?: number;
  palaceEmperorHp?: number;
  palaceEmperorMaxHp?: number;
  palaceCombatLastLog?: string | null;
  activeRebellionLabel?: string | null;
  onEnterRealRebellion?: () => void;
  onOpenPalaceDefense?: () => void;
  onOpenInnerCourt?: () => void;
  onPalaceRoomAction?: (roomId: PalaceRoomId) => void;
  onPalaceAttack?: () => void;
  onWalkToPalaceRoom?: (roomId: PalaceRoomId) => void;
  onEnterCity: (cityId: PlayableCityId) => void;
  onEnterPalace: () => void;
  onExitToWorld: () => void;
  onExitToCity: () => void;
  onSwitchClassic: () => void;
  onTriggerInteract: (item: InteriorInteractable) => void;
}

export const StorybookSceneOverlay: React.FC<StorybookSceneOverlayProps> = ({
  scene,
  activeCity,
  terrain,
  playerPos,
  nearbyCity,
  activeInteractable,
  palaceRoomName,
  palaceRoomId = 'courtyard',
  palaceViewMode = 'map',
  palaceZoomMode = 'walk',
  onTogglePalaceZoom,
  onEnterRoomDetail,
  onEnterRoom3D,
  onExitRoomDetail,
  palacePendingCount = 0,
  palaceTreasuryGold = 0,
  palaceTreasuryFood = 0,
  palaceInnerGold = 0,
  palaceInnerFood = 0,
  palaceImageStatus = 'loaded',
  palaceBlockedHint = null,
  palaceCombatActive = false,
  palaceCombatDefenders = 0,
  palaceCombatAttackers = 0,
  palaceEmperorHp = 180,
  palaceEmperorMaxHp = 180,
  palaceCombatLastLog = null,
  activeRebellionLabel = null,
  onEnterRealRebellion,
  onOpenPalaceDefense,
  onOpenInnerCourt,
  onPalaceRoomAction,
  onPalaceAttack,
  onWalkToPalaceRoom,
  onEnterCity,
  onEnterPalace,
  onExitToWorld,
  onExitToCity,
  onSwitchClassic,
  onTriggerInteract,
}) => {
  // Collapse palace controls by default so the grand Imperial Palace stays unobstructed!
  const [palaceMenuOpen, setPalaceMenuOpen] = useState(false);
  const scenePanelDrag = useDraggableOffset({ storageKey: 'storybook-scene-panel-offset' });
  const activeSpec = PALACE_ROOM_SPEC_MAP[palaceRoomId];

  // Palace3DViewport renders its own isolated solid-rgba HUD (no overlapping 2D overlay or backdrop-filter)
  if (scene === 'palace' && palaceViewMode === '3d') {
    return null;
  }

  if (scene === 'classic') {
    return (
      <div className="fixed top-[62px] left-2.5 z-20 pointer-events-auto">
        <button
          type="button"
          data-testid="switch-storybook-btn"
          onClick={onExitToWorld}
          className="px-2.5 py-1.5 rounded-xl bg-[#78350F]/92 hover:bg-[#92400E] border border-[#FDE047]/70 text-[#FEF3C7] text-[11px] font-bold shadow cursor-pointer"
        >
          🗺️ 返回故事書大地圖
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Top-Left Compact Live Scene Readout + Collapsible & Draggable Palace Menu */}
      <div
        ref={scenePanelDrag.panelRef}
        data-testid="storybook-top-panel"
        style={{ transform: `translate(${scenePanelDrag.offset.x}px, ${scenePanelDrag.offset.y}px)` }}
        className={`fixed top-[54px] left-2 pointer-events-auto flex flex-col gap-1.5 max-w-[calc(100vw-118px)] sm:max-w-[290px] ${
          scenePanelDrag.isDragging ? 'z-[29]' : palaceMenuOpen ? 'z-[25]' : 'z-20'
        }`}
      >
        <div className="rounded-xl bg-[#1D1610]/90 backdrop-blur-sm border border-[#C8A464]/55 px-2.5 py-1.5 shadow-lg space-y-0.5">
          <div
            {...scenePanelDrag.handleProps}
            data-testid="storybook-panel-drag-handle"
            title="按住拖曳移動位置"
            className="flex items-center justify-between gap-1.5 text-[11px] font-bold text-[#FDE68A] cursor-move touch-none select-none"
          >
            <span className="truncate flex items-center gap-1 min-w-0">
              <span className="text-[#D4AF37]/85 shrink-0" aria-hidden="true">⠿</span>
              <span className="truncate">
                {scene === 'world'
                  ? '🗺️ 天下輿圖'
                  : scene === 'city'
                    ? `🏙️ ${activeCity.name}`
                    : `🏯 皇宮・${palaceRoomName ?? '迴廊'}`}
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {scenePanelDrag.hasMoved && (
                <button
                  type="button"
                  data-testid="storybook-panel-reset-btn"
                  onClick={scenePanelDrag.reset}
                  title="重設面板位置"
                  className="px-1.5 py-0.5 rounded bg-[#2A2013] hover:bg-[#3A2D1C] border border-[#C8A464]/45 text-[#E6D5B8] text-[9.5px] font-semibold cursor-pointer"
                >
                  歸位
                </button>
              )}
              {scene === 'palace' && (
                <button
                  type="button"
                  data-testid="palace-menu-toggle-btn"
                  onClick={() => setPalaceMenuOpen((o) => !o)}
                  className="px-2 py-0.5 rounded-lg bg-[#78350F]/90 hover:bg-[#92400E] border border-[#FDE047]/60 text-[#FEF3C7] text-[10px] font-bold shrink-0 cursor-pointer"
                >
                  {palaceMenuOpen ? '收合 ▲' : `選單${palacePendingCount > 0 ? `(${palacePendingCount})` : ''} ▾`}
                </button>
              )}
            </div>
          </div>

          {scene === 'world' && (
            <div className="text-[10px] text-[#E6D5B8] leading-snug" data-testid="storybook-terrain-badge">
              腳下：<strong className="text-[#86EFAC]">{terrain.label}</strong>
              <span className="ml-1 text-[#C4B28F]">（移速 ×{terrain.speedMult.toFixed(2)}）</span>
            </div>
          )}

          {scene === 'city' && (
            <div className="text-[10px] text-[#E6D5B8]">
              點按地面行走；行出南門回天下圖
            </div>
          )}

          {scene === 'palace' && (
            <>
              {/* Compact side-by-side 國庫 vs 內帑 balance strip */}
              <div className="text-[10px] text-[#E6D5B8] font-mono-num leading-tight" data-testid="palace-status-strip">
                <span className="text-[#93C5FD]">國庫</span>{' '}
                <strong className="text-[#FDE047]">{palaceTreasuryGold.toLocaleString()}</strong>金
                <span className="mx-1 text-[#6B5A42]">｜</span>
                <span className="text-[#FCD34D]">內帑</span>{' '}
                <strong className="text-[#FDE047]">{palaceInnerGold.toLocaleString()}</strong>金/
                <strong className="text-[#86EFAC]">{palaceInnerFood.toLocaleString()}</strong>糧
                {palacePendingCount > 0 && (
                  <>
                    <span className="mx-1 text-[#6B5A42]">·</span>
                    <span className="text-[#FDE047] font-bold">奏{palacePendingCount}</span>
                  </>
                )}
              </div>
              {palaceImageStatus !== 'loaded' && (
                <div className="text-[9px] text-[#FDBA74]">
                  {palaceImageStatus === 'loading' ? '皇宮繪卷載入中…' : '底圖載入異常，已啟用結構備援圖'}
                </div>
              )}
              {palaceBlockedHint && (
                <div className="text-[9px] text-[#FCA5A5]" data-testid="palace-blocked-hint">
                  阻擋：{palaceBlockedHint}
                </div>
              )}
            </>
          )}
        </div>

        {/* Collapsible Palace Action Drawer (closed by default to keep screen clean!) */}
        {scene === 'palace' && palaceMenuOpen && (
          <div
            data-testid="palace-collapsible-menu"
            className="rounded-xl bg-[#1D1610]/94 backdrop-blur-sm border border-[#D4AF37]/60 p-2 shadow-2xl space-y-1.5"
          >
            <div className="grid grid-cols-2 gap-1">
              {palaceViewMode === 'detail' && onExitRoomDetail ? (
                <button
                  type="button"
                  data-testid="palace-back-map-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onExitRoomDetail();
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#2A2013] hover:bg-[#3A2D1C] border border-[#FDE047]/60 text-[#FEF08A] text-[10px] font-bold cursor-pointer"
                >
                  ↩ 回皇宮總圖
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="scene-exit-city-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onExitToCity();
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#2A2013] hover:bg-[#3A2D1C] border border-[#C8A464]/55 text-[#FDE68A] text-[10px] font-bold cursor-pointer"
                >
                  ← 出宮
                </button>
              )}
              {palaceViewMode === 'map' && onTogglePalaceZoom ? (
                <button
                  type="button"
                  data-testid="palace-zoom-toggle-btn"
                  onClick={onTogglePalaceZoom}
                  className="px-2 py-1.5 rounded-lg bg-[#4A2511] hover:bg-[#5E3016] border border-[#FDE047]/55 text-[#FEF3C7] text-[10px] font-bold cursor-pointer"
                >
                  {palaceZoomMode === 'overview' ? '🔍 近景' : '🗺️ 全景'}
                </button>
              ) : onEnterRoom3D && activeSpec.supports3D ? (
                <button
                  type="button"
                  data-testid="palace-enter-3d-menu-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onEnterRoom3D(palaceRoomId as 'throne' | 'bedchamber');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#1D4ED8] border border-[#93C5FD]/75 text-[#EFF6FF] text-[10px] font-bold cursor-pointer"
                >
                  🧊 進入 3D 實景
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="scene-exit-city-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onExitToCity();
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#2A2013] hover:bg-[#3A2D1C] border border-[#C8A464]/55 text-[#FDE68A] text-[10px] font-bold cursor-pointer"
                >
                  ← 出宮
                </button>
              )}
              {onEnterRoomDetail && palaceViewMode === 'map' && (
                <button
                  type="button"
                  data-testid="palace-enter-detail-menu-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onEnterRoomDetail(palaceRoomId);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#5B3A18] hover:bg-[#71491F] border border-[#FDE047]/65 text-[#FEF3C7] text-[10px] font-bold cursor-pointer"
                >
                  🔍 殿內近景
                </button>
              )}
              {onEnterRoom3D && activeSpec.supports3D && palaceViewMode === 'map' && (
                <button
                  type="button"
                  data-testid="palace-enter-3d-menu-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onEnterRoom3D(palaceRoomId as 'throne' | 'bedchamber');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#1D4ED8] border border-[#93C5FD]/75 text-[#EFF6FF] text-[10px] font-bold cursor-pointer"
                >
                  🧊 3D 實景
                </button>
              )}
              {onOpenPalaceDefense && (
                <button
                  type="button"
                  data-testid="palace-defense-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onOpenPalaceDefense();
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#FCA5A5]/65 text-[#FEE2E2] text-[10px] font-bold cursor-pointer"
                >
                  🛡️ 防禦／平叛
                </button>
              )}
              {onOpenInnerCourt && (
                <button
                  type="button"
                  data-testid="palace-inner-court-btn"
                  onClick={() => {
                    setPalaceMenuOpen(false);
                    onOpenInnerCourt();
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#78350F] hover:bg-[#92400E] border border-[#FDE047]/65 text-[#FEF3C7] text-[10px] font-bold cursor-pointer"
                >
                  🪙 內帑／國庫
                </button>
              )}
            </div>

            {onWalkToPalaceRoom && (
              <div className="pt-1 border-t border-[#C8A464]/25 space-y-1" data-testid="palace-room-chips">
                <div className="flex items-center justify-between text-[9px] text-[#C4B28F]">
                  <span>全部 {PALACE_ROOM_SPECS.length} 處宮廷分區</span>
                  <span className="font-mono-num text-[#FDE68A]">
                    人物比例 ×{(palaceViewMode === 'detail' ? activeSpec.detailSpriteScale : activeSpec.mapSpriteScale).toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 max-h-[210px] overflow-y-auto pr-0.5">
                  {PALACE_ROOM_SPECS.map((rm) => (
                    <button
                      key={rm.id}
                      type="button"
                      data-testid={`palace-room-chip-${rm.id}`}
                      onClick={() => {
                        setPalaceMenuOpen(false);
                        onWalkToPalaceRoom(rm.id);
                      }}
                      className={`px-1.5 py-1 rounded-lg text-[9.5px] font-bold border cursor-pointer flex items-center justify-between gap-1 ${
                        palaceRoomId === rm.id
                          ? 'bg-[#7C2D12]/95 border-[#FDE047] text-[#FEF3C7]'
                          : 'bg-[#261D15] border-[#C8A464]/40 text-[#E6D5B8] hover:text-[#FDE68A]'
                      }`}
                    >
                      <span className="truncate">{rm.icon} {rm.shortName}</span>
                      {rm.supports3D ? (
                        <span className="text-[8px] px-1 rounded bg-[#1E3A5F] text-[#93C5FD] shrink-0">3D</span>
                      ) : rm.isNewExpansion ? (
                        <span className="text-[8px] px-1 rounded bg-[#14532D] text-[#86EFAC] shrink-0">新</span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="text-[9px] text-[#9E8A6A] font-mono-num text-right">
              國庫糧 {palaceTreasuryFood.toLocaleString()}
            </div>
          </div>
        )}

        {/* Urgent REAL Minister Rebellion Siege Alert */}
        {activeRebellionLabel && !palaceCombatActive && (
          <div
            className="rounded-xl bg-[#7F1D1D]/95 border-2 border-[#FEF08A] px-2.5 py-2 shadow-xl space-y-1.5"
            data-testid="real-rebellion-alert"
          >
            <div className="text-[10px] font-bold text-[#FEF08A] leading-snug">
              🔥 真實叛變圍城：{activeRebellionLabel}
            </div>
            {onEnterRealRebellion && (
              <button
                type="button"
                data-testid="enter-real-rebellion-btn"
                onClick={onEnterRealRebellion}
                className="w-full py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] border border-[#FEF08A] text-white text-[10px] font-bold cursor-pointer"
              >
                ⚔️ 入宮親征迎戰（實戰・影響存檔）
              </button>
            )}
          </div>
        )}

        {/* Live Palace Combat Banner when battle/drill is active */}
        {scene === 'palace' && palaceCombatActive && (
          <div
            className="rounded-xl bg-[#4A1210]/92 border border-[#FCA5A5]/70 px-2.5 py-1.5 shadow-lg space-y-1"
            data-testid="palace-combat-hud"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[#FEE2E2]">
              <span>⚔️ 宮內激戰中</span>
              <span className="font-mono-num">
                守 {palaceCombatDefenders} vs 敵 {palaceCombatAttackers}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] text-[#FDE68A] shrink-0">聖駕護盾</span>
              <div className="flex-1 h-1.5 rounded-full bg-[#2B0C0A] overflow-hidden">
                <div
                  className="h-full bg-[#FACC15]"
                  style={{ width: `${Math.max(0, Math.round((palaceEmperorHp / palaceEmperorMaxHp) * 100))}%` }}
                />
              </div>
              <span className="text-[9px] font-mono-num text-[#FEF08A] shrink-0">
                {palaceEmperorHp}
              </span>
            </div>
            {palaceCombatLastLog && (
              <div className="text-[9px] text-[#FECACA] leading-snug truncate">
                {palaceCombatLastLog}
              </div>
            )}
          </div>
        )}

        {/* Non-palace quick switch */}
        {scene === 'city' && (
          <button
            type="button"
            data-testid="scene-exit-world-btn"
            onClick={onExitToWorld}
            className="self-start px-2 py-1 rounded-lg bg-[#2A2013]/92 border border-[#C8A464]/60 text-[#FDE68A] text-[10px] font-bold cursor-pointer"
          >
            ← 出城回天下圖
          </button>
        )}
        {scene === 'world' && (
          <button
            type="button"
            data-testid="switch-classic-btn"
            onClick={onSwitchClassic}
            className="self-start px-2 py-1 rounded-lg bg-[#1F2A22]/90 border border-[#86EFAC]/45 text-[#BBF7D0] text-[10px] font-bold cursor-pointer"
          >
            🪓 荒野採集場
          </button>
        )}
      </div>

      {/* Subtle Mini-Map Indicator in World Mode (desktop & tablet) */}
      {scene === 'world' && (
        <div
          className="hidden sm:block fixed bottom-[92px] right-3 z-20 pointer-events-none rounded-lg bg-[#1B140F]/88 border border-[#C8A464]/60 p-1.5 shadow-lg"
          style={{ width: 156 }}
        >
          <div className="relative w-full aspect-[16/9] rounded bg-[#234C5C] overflow-hidden border border-[#C8A464]/35">
            {STORYBOOK_CITIES.map((c) => (
              <span
                key={c.id}
                style={{
                  left: `${(c.x / STORYBOOK_WORLD_W) * 100}%`,
                  top: `${(c.y / STORYBOOK_WORLD_H) * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#FDE68A] border border-[#451A03]"
              />
            ))}
            <span
              style={{
                left: `${(playerPos.x / STORYBOOK_WORLD_W) * 100}%`,
                top: `${(playerPos.y / STORYBOOK_WORLD_H) * 100}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#EF4444] border border-white"
            />
          </div>
          <div className="text-[9px] text-[#D2BE9B] text-center mt-0.5 font-mono-num">
            {Math.round(playerPos.x)}, {Math.round(playerPos.y)} · {terrain.label}
          </div>
        </div>
      )}

      {/* Palace Sword Attack Button (Bottom-Right, shown prominently during active combat!) */}
      {scene === 'palace' && onPalaceAttack && palaceCombatActive && (
        <div className="fixed bottom-[94px] right-3 z-20 pointer-events-auto">
          <button
            type="button"
            data-testid="palace-attack-btn"
            onClick={onPalaceAttack}
            className="w-14 h-14 rounded-full border-2 shadow-xl font-bold text-[11px] flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-transform bg-[#991B1B]/95 border-[#FDE047] text-[#FEF3C7] animate-pulse"
          >
            <span className="text-base leading-none">⚔️</span>
            <span className="text-[9px] mt-0.5">揮劍</span>
          </button>
        </div>
      )}

      {/* Contextual Action Button (Bottom-Center, Thumb-friendly on mobile!) */}
      <div className="fixed bottom-[86px] left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center gap-1.5 max-w-[92vw]">
        {scene === 'world' && nearbyCity && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="enter-nearby-city-btn"
              onClick={() => onEnterCity(nearbyCity.id)}
              className="px-4 py-2 rounded-xl bg-[#B45309] hover:bg-[#D97706] border-2 border-[#FDE047] text-[#FFFBEB] text-xs font-bold shadow-xl cursor-pointer whitespace-nowrap"
            >
              🚪 進入「{nearbyCity.name}」（實地城圖）
            </button>
            {nearbyCity.id === 'capital' && (
              <button
                type="button"
                data-testid="enter-palace-direct-btn"
                onClick={onEnterPalace}
                className="px-3 py-2 rounded-xl bg-[#7C2D12] hover:bg-[#9A3412] border-2 border-[#FDE047] text-[#FEF3C7] text-xs font-bold shadow-xl cursor-pointer whitespace-nowrap"
              >
                🏯 入宮
              </button>
            )}
          </div>
        )}

        {scene === 'palace' && palaceViewMode === 'detail' && !palaceCombatActive && (
          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {onExitRoomDetail && (
              <button
                type="button"
                data-testid="palace-detail-back-btn"
                onClick={onExitRoomDetail}
                className="px-2.5 py-1.5 rounded-xl bg-[#2A2013]/95 hover:bg-[#3A2D1C] border border-[#C8A464]/70 text-[#FDE68A] text-[10.5px] font-bold shadow-lg cursor-pointer whitespace-nowrap"
              >
                ↩ 回總圖
              </button>
            )}
            {onPalaceRoomAction && (
              <button
                type="button"
                data-testid="palace-room-action-btn"
                onClick={() => onPalaceRoomAction(palaceRoomId)}
                className="px-3 py-1.5 rounded-xl bg-[#B45309] hover:bg-[#D97706] border-2 border-[#FDE047] text-[#FFFBEB] text-[10.5px] font-bold shadow-xl cursor-pointer whitespace-nowrap"
              >
                {activeSpec.icon} {activeSpec.primaryActionLabel}
              </button>
            )}
            {onEnterRoom3D && activeSpec.supports3D && (
              <button
                type="button"
                data-testid="palace-enter-3d-btn"
                onClick={() => onEnterRoom3D(palaceRoomId as 'throne' | 'bedchamber')}
                className="px-2.5 py-1.5 rounded-xl bg-[#1E3A5F]/95 hover:bg-[#1D4ED8] border border-[#93C5FD]/85 text-[#EFF6FF] text-[10.5px] font-bold shadow-xl cursor-pointer whitespace-nowrap"
              >
                🧊 3D 實景
              </button>
            )}
          </div>
        )}

        {scene === 'palace' && palaceViewMode === 'map' && !palaceCombatActive && (
          <div className="flex items-center gap-1.5">
            {onEnterRoomDetail && (
              <button
                type="button"
                data-testid="palace-enter-detail-btn"
                onClick={() => onEnterRoomDetail(palaceRoomId)}
                className="px-3 py-1.5 rounded-xl bg-[#5B3A18]/95 hover:bg-[#71491F] border border-[#FDE047]/75 text-[#FEF3C7] text-[10.5px] font-bold shadow-xl cursor-pointer whitespace-nowrap"
              >
                🔍 進入殿內近景
              </button>
            )}
            {onEnterRoom3D && activeSpec.supports3D && (
              <button
                type="button"
                data-testid="palace-enter-3d-btn"
                onClick={() => onEnterRoom3D(palaceRoomId as 'throne' | 'bedchamber')}
                className="px-2.5 py-1.5 rounded-xl bg-[#1E3A5F]/95 hover:bg-[#1D4ED8] border border-[#93C5FD]/85 text-[#EFF6FF] text-[10.5px] font-bold shadow-xl cursor-pointer whitespace-nowrap"
              >
                🧊 3D 實景
              </button>
            )}
          </div>
        )}

        {(scene === 'city' || (scene === 'palace' && palaceViewMode === 'map')) && activeInteractable && (
          <button
            type="button"
            data-testid="interior-interact-btn"
            onClick={() => onTriggerInteract(activeInteractable)}
            className="px-3.5 py-2 rounded-xl bg-[#B45309] hover:bg-[#D97706] border-2 border-[#FDE047] text-[#FFFBEB] text-[11px] font-bold shadow-xl cursor-pointer truncate max-w-[82vw]"
          >
            ✨ {activeInteractable.label} — {activeInteractable.hint.slice(0, 14)}
          </button>
        )}
      </div>
    </>
  );
};

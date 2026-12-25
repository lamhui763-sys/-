import React, { useState } from 'react';
import {
  CITY_TEMPLATES,
  getTerrainAt,
  ISLAND_CENTER_X,
  ISLAND_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../shared/rules';
import { ensureFeudalState, getWorksBuildCostMultiplier, scaleBuildCost } from '../shared/feudal';
import {
  CANAL_TEMPLATES,
  getCanalAggregateBonuses,
  getTopographyAt,
} from '../shared/systems';
import { computeTalentBonuses, ensureTalentMarket } from '../shared/talent';
import { ensureGovernanceExtensions } from '../shared/governance';
import { ASSET_URLS } from '../game/assets';
import { PALACE_ROOM_SPECS, type PalaceRoomId } from '../game/palaceLayout';
import type { FeudalCity, IslandState, Player } from '../shared/types';

interface WorldMapModalProps {
  island: IslandState;
  me: Player;
  onClose: () => void;
  onTravelToSite: (x: number, y: number, label: string) => void;
  onOpenEmpireTab: () => void;
  onBuildCanal?: (templateId: string) => void;
  onAssignCityLeader?: (cityId: string, role: 'governor' | 'general', talentId: string | null) => void;
  onCabinetAction?: (action: 'generate_brief' | 'approve_brief' | 'reject_brief') => void;
  onSuppressBandits?: (unitsCommitted?: number) => void;
  onEnterPlayableCity?: (cityId: 'capital' | 'city_qingzhou' | 'city_nanling' | 'city_yingzhou' | 'city_xijing') => void;
  onEnterPlayablePalace?: () => void;
  onEnterPlayablePalaceRoom?: (roomId: PalaceRoomId) => void;
}

const WORLD_MAP_ARTWORK_URL =
  '/assets/aistudio/media-generation-a-beautiful-top-down-fantasy-w-0-590f7e7c-bee4-4428-9875-93c06403565e_d5c11557.webp';

// Exact coordinates matching the 5 baked-in English ribbons on the 2048x1152 storybook map artwork
const STORYBOOK_CITY_HOTSPOTS: ReadonlyArray<{
  id: 'capital' | 'city_qingzhou' | 'city_nanling' | 'city_yingzhou' | 'city_xijing';
  label: string;
  subLabel: string;
  leftPct: number;
  topPct: number;
  hotspotTopPct: number;
  hotspotLeftPct: number;
  anchor: 'center' | 'left' | 'right';
}> = [
  {
    id: 'capital',
    label: '首府皇城',
    subLabel: '王島中央',
    leftPct: 50.0,
    topPct: 45.7,
    hotspotLeftPct: 50.0,
    hotspotTopPct: 30.5,
    anchor: 'center',
  },
  {
    id: 'city_qingzhou',
    label: '青州平原城',
    subLabel: '東方平原',
    leftPct: 81.8,
    topPct: 44.3,
    hotspotLeftPct: 82.0,
    hotspotTopPct: 31.5,
    anchor: 'center',
  },
  {
    id: 'city_nanling',
    label: '南嶺鎮遠城',
    subLabel: '南方山地',
    leftPct: 42.6,
    topPct: 89.4,
    hotspotLeftPct: 42.6,
    hotspotTopPct: 79.0,
    anchor: 'center',
  },
  {
    id: 'city_yingzhou',
    label: '瀛洲貿易港城',
    subLabel: '西方海港',
    leftPct: 7.8,
    topPct: 55.5,
    hotspotLeftPct: 8.8,
    hotspotTopPct: 45.5,
    anchor: 'left',
  },
  {
    id: 'city_xijing',
    label: '西境綠洲鎮',
    subLabel: '沙漠綠洲',
    leftPct: 87.2,
    topPct: 85.3,
    hotspotLeftPct: 87.2,
    hotspotTopPct: 74.5,
    anchor: 'right',
  },
];

type MapLayer = 'world' | 'city' | 'palace';

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  island,
  me,
  onClose,
  onTravelToSite,
  onOpenEmpireTab,
  onBuildCanal,
  onAssignCityLeader,
  onCabinetAction,
  onSuppressBandits,
  onEnterPlayableCity,
  onEnterPlayablePalace,
  onEnterPlayablePalaceRoom,
}) => {
  const [layer, setLayer] = useState<MapLayer>('world');
  const [selectedCityId, setSelectedCityId] = useState<string>('capital');
  const [palaceRoom, setPalaceRoom] = useState<PalaceRoomId>('throne');

  const feudal = ensureFeudalState(island);
  ensureGovernanceExtensions(island, feudal);
  const market = ensureTalentMarket(island);
  const cities = feudal.cities ?? [];
  const fortresses = feudal.fortresses ?? [];
  const canals = feudal.canals ?? [];
  const canalIds = new Set(canals.map((c) => c.id));
  const canalBonuses = getCanalAggregateBonuses(canals);
  const worksPct = computeTalentBonuses(market).worksPct;
  const costMult = getWorksBuildCostMultiplier(feudal, worksPct);
  const currentTopo = getTopographyAt(me.x, me.y, canals, getTerrainAt(me.x, me.y));
  const bandits = feudal.bandits;
  const caravans = feudal.caravans ?? [];
  const pendingMems = (feudal.government?.memorials ?? []).filter(
    (m) => m.status === 'pending' || m.status === 'debated'
  );

  const selectedCity: FeudalCity | null =
    selectedCityId === 'capital' ? null : cities.find((c) => c.id === selectedCityId) ?? null;
  const isCapitalSelected = selectedCityId === 'capital' || !selectedCity;

  const openCityDetail = (cityId: string) => {
    if (
      onEnterPlayableCity &&
      (cityId === 'capital' ||
        cityId === 'city_qingzhou' ||
        cityId === 'city_nanling' ||
        cityId === 'city_yingzhou' ||
        cityId === 'city_xijing')
    ) {
      onEnterPlayableCity(cityId);
      return;
    }
    setSelectedCityId(cityId);
    setLayer('city');
  };

  return (
    <div
      data-testid="world-map-backdrop"
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-[#0C0A09]/70 md:p-4 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="分層山河地圖"
        data-testid="world-map-modal"
        className="w-full md:max-w-4xl max-h-[90vh] rounded-t-2xl md:rounded-2xl border-2 border-[#C8A464]/65 shadow-2xl flex flex-col overflow-hidden bg-[#221A14]"
      >
        {/* Header with Breadcrumb Back Navigation */}
        <div className="px-4 py-3 border-b border-[#C8A464]/35 flex items-center justify-between gap-2 shrink-0 bg-[#1B140F]">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {layer !== 'world' && (
                <button
                  type="button"
                  data-testid="map-back-btn"
                  onClick={() => setLayer(layer === 'palace' ? 'city' : 'world')}
                  className="px-2 py-1 rounded-lg bg-[#3A2C1B] hover:bg-[#4E3B24] border border-[#F6C445]/50 text-[#FDE047] text-[11px] font-bold cursor-pointer"
                >
                  ← {layer === 'palace' ? '返回首府城圖' : '返回天下全圖'}
                </button>
              )}
              <h2 className="text-sm md:text-base font-bold text-[#FDE68A] truncate">
                {layer === 'world'
                  ? '🗺️ 天下輿圖（故事書分層地圖）'
                  : layer === 'city'
                    ? isCapitalSelected
                      ? '👑 首府皇城・城內詳圖'
                      : `🏙️ ${selectedCity?.name}・城內詳圖`
                    : '🏯 皇宮內廷・禁中詳圖'}
              </h2>
            </div>
            <p className="text-[11px] text-[#D2BE9B] truncate mt-0.5">
              {layer === 'world'
                ? `點按皇城／四大州城進入城圖 · 座標 (${Math.round(me.x)}, ${Math.round(me.y)})`
                : layer === 'city'
                  ? isCapitalSelected
                    ? '點按中央金色皇宮可進入「皇宮內廷圖」批閱奏摺與接見大臣'
                    : '可檢視城防建築並指派知府與駐軍統帥'
                  : '太和朝堂・御書房・乾清寢宮・御花園'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEmpireTab();
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#2A2013] hover:bg-[#3A2C1B] border border-[#F6C445]/45 text-[#FDE047] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              建城/要塞
            </button>
            <button
              type="button"
              data-testid="world-map-close-btn"
              onClick={onClose}
              aria-label="關閉世界大地圖"
              className="px-3 py-1.5 rounded-xl bg-[#3A221D] hover:bg-[#4F2D27] border border-[#FCA5A5]/45 text-[#FECACA] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              關閉
            </button>
          </div>
        </div>

        {/* Layer Quick Tabs */}
        <div className="px-3 py-2 bg-[#2A2018] border-b border-[#C8A464]/20 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            data-testid="map-layer-world-btn"
            onClick={() => setLayer('world')}
            className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
              layer === 'world' ? 'bg-[#B45309] text-[#FEF3C7]' : 'bg-[#1B140F] text-[#D2BE9B]'
            }`}
          >
            1. 天下全圖
          </button>
          <button
            type="button"
            data-testid="map-layer-city-btn"
            onClick={() => openCityDetail(selectedCityId)}
            className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
              layer === 'city' ? 'bg-[#B45309] text-[#FEF3C7]' : 'bg-[#1B140F] text-[#D2BE9B]'
            }`}
          >
            2. {isCapitalSelected ? '首府皇城' : selectedCity?.name}
          </button>
          <button
            type="button"
            data-testid="map-layer-palace-btn"
            onClick={() => {
              setSelectedCityId('capital');
              setLayer('palace');
            }}
            className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
              layer === 'palace' ? 'bg-[#B45309] text-[#FEF3C7]' : 'bg-[#1B140F] text-[#D2BE9B]'
            }`}
          >
            3. 皇宮內廷 ({pendingMems.length}奏)
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-3 md:p-4 space-y-3">
          {layer === 'world' && (
            <>
              {/* Warm Storybook Illustrated World Map (2048x1152) with Opaque Chinese Banners */}
              <div className="rounded-xl bg-[#2A2013] border-2 border-[#C8A464]/80 p-1 overflow-hidden shadow-xl">
                <div
                  className="relative w-full aspect-[16/9] rounded-lg overflow-hidden select-none bg-[#234C5C]"
                  data-testid="world-map-artwork-container"
                >
                  <img
                    src={WORLD_MAP_ARTWORK_URL}
                    alt="天下輿圖（暖色故事書風格）"
                    draggable={false}
                    className="w-full h-full object-cover block"
                  />

                  {/* Subtle warm parchment corner title covering the empty bottom-right cartouche */}
                  <div className="hidden sm:flex absolute right-[2.2%] bottom-[2.2%] w-[11.2%] h-[6.2%] items-center justify-center rounded-md bg-[#EEDAB0]/95 border border-[#8C6631] shadow text-[10px] font-bold text-[#4A2B0E] tracking-widest pointer-events-none">
                    天下輿圖
                  </div>

                  {/* Direct clickable hotspots over each illustrated city + opaque Chinese scroll banners covering every English label */}
                  {STORYBOOK_CITY_HOTSPOTS.map((spot) => {
                    const isCapital = spot.id === 'capital';
                    const founded = isCapital ? null : cities.find((c) => c.id === spot.id);
                    const tpl = isCapital ? null : CITY_TEMPLATES.find((t) => t.id === spot.id);
                    const handleClick = () => {
                      if (isCapital) {
                        openCityDetail('capital');
                      } else if (founded) {
                        openCityDetail(founded.id);
                      } else if (tpl) {
                        onTravelToSite(tpl.x, tpl.y, tpl.name);
                        onClose();
                      }
                    };

                    const bannerPositionStyle: React.CSSProperties =
                      spot.anchor === 'left'
                        ? { top: `${spot.topPct}%` }
                        : spot.anchor === 'right'
                          ? { top: `${spot.topPct}%` }
                          : { left: `${spot.leftPct}%`, top: `${spot.topPct}%` };

                    const bannerAnchorClass =
                      spot.anchor === 'left'
                        ? 'left-[1.2%] sm:left-[7.8%] sm:-translate-x-1/2 -translate-y-1/2'
                        : spot.anchor === 'right'
                          ? 'right-[1.2%] sm:right-auto sm:left-[87.2%] sm:-translate-x-1/2 -translate-y-1/2'
                          : '-translate-x-1/2 -translate-y-1/2';

                    return (
                      <React.Fragment key={spot.id}>
                        {/* Transparent hit area directly over the illustrated city / golden palace */}
                        <button
                          type="button"
                          aria-label={isCapital ? '點按首府皇城進入城內詳圖' : `點按${spot.label}`}
                          data-testid={`map-hotspot-${spot.id}`}
                          onClick={handleClick}
                          style={{
                            left: `${spot.hotspotLeftPct}%`,
                            top: `${spot.hotspotTopPct}%`,
                          }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full cursor-pointer transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE047] ${
                            isCapital
                              ? 'w-[16%] h-[22%] border-2 border-[#FDE047]/0 hover:border-[#FDE047]/70 hover:bg-[#FDE047]/15'
                              : 'w-[13%] h-[16%] border-2 border-[#FEF3C7]/0 hover:border-[#FEF3C7]/70 hover:bg-[#FEF3C7]/15'
                          }`}
                          title={
                            isCapital
                              ? '點按首府皇城／金色宮殿入城'
                              : founded
                                ? `點按進入「${founded.name} Lv.${founded.level}」城內詳圖`
                                : `前往「${spot.label}」（${spot.subLabel}）`
                          }
                        />

                        {/* Opaque warm parchment Chinese banner covering the exact baked-in English label */}
                        <button
                          type="button"
                          data-testid={`map-city-${spot.id}`}
                          onClick={handleClick}
                          style={bannerPositionStyle}
                          className={`absolute z-10 ${bannerAnchorClass} px-2 py-0.5 sm:px-3 sm:py-1 rounded-md border shadow-[0_2px_6px_rgba(30,15,5,0.65)] cursor-pointer transition-transform hover:scale-105 active:scale-95 whitespace-nowrap flex items-center gap-1 ${
                            isCapital
                              ? 'bg-[#F8E2A6] border-[#78350F] text-[#3B1D06] min-w-[78px] sm:min-w-[116px] justify-center'
                              : founded
                                ? 'bg-[#F3DFB4] border-[#7C4A19] text-[#3A1E05] min-w-[74px] sm:min-w-[108px] justify-center'
                                : 'bg-[#EFE0BE] border-[#6E532B] text-[#3B2511] min-w-[74px] sm:min-w-[104px] justify-center'
                          }`}
                        >
                          <span className="text-[10px] sm:text-xs font-bold leading-tight tracking-wide">
                            {isCapital ? '👑 首府皇城' : spot.label}
                          </span>
                          {founded && (
                            <span className="hidden sm:inline text-[10px] font-bold text-[#9A3412]">
                              Lv.{founded.level}
                            </span>
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}

                  {/* Direct click badge above Golden Palace to jump straight into Palace Interior */}
                  <button
                    type="button"
                    data-testid="map-direct-palace-btn"
                    onClick={() => {
                      if (onEnterPlayablePalace) {
                        onEnterPlayablePalace();
                        return;
                      }
                      setSelectedCityId('capital');
                      setLayer('palace');
                    }}
                    style={{ left: '50%', top: '17.5%' }}
                    className="absolute z-10 -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-[#78350F]/90 hover:bg-[#92400E] border border-[#FDE047]/80 text-[#FEF3C7] text-[10px] sm:text-[11px] font-bold shadow cursor-pointer whitespace-nowrap"
                  >
                    🏯 皇宮內廷
                  </button>

                  {/* Compact Player Position Pin (placed cleanly off the capital banner when inside capital) */}
                  {(() => {
                    const nearCapital =
                      Math.hypot(me.x - ISLAND_CENTER_X, me.y - ISLAND_CENTER_Y) < 1200;
                    const px = nearCapital
                      ? 64.5
                      : Math.max(8, Math.min(92, (me.x / WORLD_WIDTH) * 100));
                    const py = nearCapital
                      ? 26.5
                      : Math.max(10, Math.min(82, (me.y / WORLD_HEIGHT) * 100));
                    return (
                      <div
                        style={{ left: `${px}%`, top: `${py}%` }}
                        title={`目前位置：${me.name} (${Math.round(me.x)}, ${Math.round(me.y)})`}
                        className="absolute z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
                      >
                        <span className="px-1.5 py-0.5 rounded bg-[#1C1917]/85 border border-[#FACC15] text-[#FDE047] text-[9px] sm:text-[10px] font-bold shadow whitespace-nowrap">
                          ● {me.name}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Compact Bandit Threat Pin (far northwest hills of central island — zero label overlap) */}
                  {bandits && bandits.threatLevel >= 25 && (
                    <div
                      style={{ left: '34.5%', top: '34.5%' }}
                      title={`山賊窩威脅 ${bandits.threatLevel}%`}
                      className="absolute z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                    >
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#7F1D1D]/92 border border-[#FECACA]/70 text-[#FEE2E2] text-[9px] sm:text-[10px] font-bold shadow whitespace-nowrap">
                        🗡️ 賊{bandits.threatLevel}%
                      </span>
                    </div>
                  )}

                  {/* Compact Caravan Icons (on sea/road routes, zero label clutter) */}
                  {caravans.slice(0, 3).map((cv, idx) => {
                    const p = Math.max(0.15, Math.min(0.85, cv.progress / 100));
                    const dest =
                      cv.toCityId === 'city_qingzhou'
                        ? { x: 81.8, y: 31.5 }
                        : cv.toCityId === 'city_nanling'
                          ? { x: 42.6, y: 78.0 }
                          : cv.toCityId === 'city_yingzhou'
                            ? { x: 14.0, y: 45.0 }
                            : { x: 84.0, y: 73.0 };
                    const cx = 50 + (dest.x - 50) * p;
                    const cy = 36 + (dest.y - 36) * p + idx * 1.2;
                    return (
                      <div
                        key={cv.id}
                        style={{ left: `${cx}%`, top: `${cy}%` }}
                        title="行進中的商隊"
                        className="absolute z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                      >
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#F59E0B] border border-[#451A03] text-[11px] shadow">
                          🐪
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bandits & Quick Actions Strip */}
              <div className="rounded-xl bg-[#1A1410] border border-[#C8A464]/35 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#FCA5A5]">🗡️ 山賊威脅 {bandits?.threatLevel ?? 0}%</span>
                  <span className="text-[#D2BE9B] ml-2">要塞 {fortresses.length} 座 · 在途商隊 {caravans.length} 支 · 已刧 {bandits?.raidedGoldTotal ?? 0} 金</span>
                </div>
                {onSuppressBandits && (
                  <button
                    type="button"
                    data-testid="map-suppress-bandits-btn"
                    onClick={() => onSuppressBandits(3)}
                    className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-[#FEE2E2] font-bold cursor-pointer"
                  >
                    派兵剿匪（3隊）
                  </button>
                )}
              </div>

              {/* Quick Travel Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded-xl bg-[#1A1410] border border-[#FDE047]/35 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#FDE047]">👑 首府皇城（中央大島）</div>
                    <div className="text-[11px] text-[#C4B28F] truncate">城牆・金色皇宮・市集・兵營・農牧莊園</div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="open-capital-city-btn"
                      onClick={() => openCityDetail('capital')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#B45309] text-[#FEF3C7] text-xs font-bold cursor-pointer"
                    >
                      入城
                    </button>
                    <button
                      type="button"
                      data-testid="travel-capital-btn"
                      onClick={() => {
                        onTravelToSite(island.structures.campfireX, island.structures.campfireY + 40, '首府皇城');
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#2B4C35] text-[#D1FAE5] text-xs font-bold cursor-pointer"
                    >
                      前往
                    </button>
                  </div>
                </div>
                {CITY_TEMPLATES.map((tpl) => {
                  const founded = cities.find((c) => c.id === tpl.id);
                  return (
                    <div key={tpl.id} className="rounded-xl bg-[#1A1410] border border-[#D9C7A3]/20 p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#86EFAC]">{tpl.name}{founded ? ` Lv.${founded.level}` : '（未建）'}</div>
                        <div className="text-[11px] text-[#C4B28F] truncate">{tpl.regionLabel} · {tpl.specialty}</div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        {founded && (
                          <button
                            type="button"
                            onClick={() => openCityDetail(founded.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#B45309] text-[#FEF3C7] text-xs font-bold cursor-pointer"
                          >
                            城圖
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onTravelToSite(tpl.x, tpl.y, tpl.name);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#355E72] text-white text-xs font-bold cursor-pointer"
                        >
                          前往
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Topography Legend */}
              <div data-testid="terrain-effects-legend" className="rounded-xl bg-[#161E24] border border-[#38BDF8]/35 p-3 space-y-2 text-xs">
                <div className="font-bold text-[#7DD3FC]">
                  ⛰️ 地勢實戰效果 · 目前所在：<span className="text-[#FDE047]">{currentTopo.label}</span>
                  <span className="text-[11px] text-[#BAE6FD] ml-2 font-normal">{currentTopo.effectText}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                  <div className="rounded bg-[#120E0D] px-2 py-1.5 border border-[#F87171]/30 text-[#FECACA]"><strong>高山禁行</strong>：需繞行山麓</div>
                  <div className="rounded bg-[#120E0D] px-2 py-1.5 border border-[#D99B38]/30 text-[#FDE68A]"><strong>丘陵緩行</strong>：採礦 +20% · 守防 +18%</div>
                  <div className="rounded bg-[#120E0D] px-2 py-1.5 border border-[#38BDF8]/30 text-[#BAE6FD]"><strong>河川沃水</strong>：灌溉 +22% · 商貿 +15%</div>
                  <div className="rounded bg-[#120E0D] px-2 py-1.5 border border-[#22D3EE]/35 text-[#67E8F9]"><strong>已通運河</strong>：{canals.length} 條（農 +{canalBonuses.farmBonusPct}% 商 +{canalBonuses.tradeBonusPct}%）</div>
                </div>
              </div>

              {/* Canals Panel */}
              <div data-testid="world-map-canals-panel" className="rounded-xl bg-[#1A1410] border border-[#22D3EE]/35 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#67E8F9]">🚢 開鑿運河</h3>
                  <span className="text-[11px] text-[#C4B28F]">已通航 {canals.length}/{CANAL_TEMPLATES.length} 條</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CANAL_TEMPLATES.map((tpl) => {
                    const built = canalIds.has(tpl.id);
                    const cWood = scaleBuildCost(tpl.costWood, costMult);
                    const cStone = scaleBuildCost(tpl.costStone, costMult);
                    const cGold = scaleBuildCost(tpl.costGold, costMult);
                    return (
                      <div key={tpl.id} className={`rounded-lg border p-2.5 text-xs space-y-1 ${built ? 'bg-[#12262A] border-[#22D3EE]/50' : 'bg-[#120E0D] border-[#D9C7A3]/20'}`}>
                        <div className="flex justify-between font-bold text-[#EFE3C8]">
                          <span>{tpl.name}</span>
                          <span className="text-[10px] text-[#67E8F9]">{tpl.fromLabel} → {tpl.toLabel}</span>
                        </div>
                        <div className="text-[11px] text-[#86EFAC]">農 +{tpl.farmBonusPct}% · 商 +{tpl.tradeBonusPct}% · 航速 +{tpl.speedBonusPct}%</div>
                        {built ? (
                          <div className="text-[11px] text-[#67E8F9] font-bold">✓ 已竣工通航</div>
                        ) : onBuildCanal && (
                          <button
                            type="button"
                            onClick={() => onBuildCanal(tpl.id)}
                            className="w-full py-1.5 rounded-lg bg-[#0E7490] text-white font-bold cursor-pointer"
                          >
                            開鑿（木{cWood} 石{cStone} 金{cGold}）
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Layer 2: Detailed City Map */}
          {layer === 'city' && (
            <div className="space-y-3" data-testid="city-detail-map">
              <div className="rounded-xl bg-[#EFE2C6] border-2 border-[#A67C3B] p-3 relative overflow-hidden">
                {/* Outer Walled City Courtyard */}
                <div className="border-4 border-[#6B5B4A] rounded-xl p-3 bg-[#E3D5AE] space-y-3">
                  <div className="text-center text-xs font-bold text-[#451A03] flex items-center justify-center gap-2">
                    <img src={ASSET_URLS.city_wall} alt="城牆" className="w-6 h-6 object-contain" />
                    <span>{isCapitalSelected ? `首府皇城（城牆 Lv.${feudal.order.wallLevel} · 夜間城內安全）` : `${selectedCity?.name} Lv.${selectedCity?.level}（人口 ${selectedCity?.population}）`}</span>
                    <img src={ASSET_URLS.city_wall} alt="城牆" className="w-6 h-6 object-contain" />
                  </div>

                  {/* Districts Grid with real SVG sprites */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-center">
                    <button
                      type="button"
                      data-testid="enter-palace-btn"
                      onClick={() => isCapitalSelected && setLayer('palace')}
                      className={`rounded-xl p-2.5 border-2 flex flex-col items-center gap-1 ${
                        isCapitalSelected
                          ? 'bg-[#FEF3C7] border-[#D97706] hover:bg-[#FDE68A] cursor-pointer shadow'
                          : 'bg-[#F5EBD6] border-[#9C8464]'
                      }`}
                    >
                      <img src={isCapitalSelected ? ASSET_URLS.imperial_palace : ASSET_URLS.official_mansion} alt="宮殿官署" className="w-16 h-14 object-contain" />
                      <div className="text-xs font-bold text-[#78350F]">{isCapitalSelected ? '👑 金色皇宮（點按入內）' : '🏛️ 知府官署'}</div>
                    </button>

                    <div className="rounded-xl p-2.5 border border-[#8B7355] bg-[#F5EBD6] flex flex-col items-center gap-1">
                      <img src={ASSET_URLS.tiled_house} alt="瓦頂民居" className="w-14 h-12 object-contain" />
                      <div className="text-xs font-bold text-[#3B2511]">民居坊市（×{isCapitalSelected ? feudal.housing.commonerCount : selectedCity?.commonerHouseCount ?? 0}）</div>
                      <img src={ASSET_URLS.civilian} alt="平民" className="w-5 h-6 object-contain" />
                    </div>

                    <div className="rounded-xl p-2.5 border border-[#8B7355] bg-[#F5EBD6] flex flex-col items-center gap-1">
                      <img src={ASSET_URLS.market_bazaar} alt="市集" className="w-14 h-12 object-contain" />
                      <div className="text-xs font-bold text-[#3B2511]">平準市集</div>
                      <img src={ASSET_URLS.merchant} alt="商人" className="w-5 h-6 object-contain" />
                    </div>

                    <div className="rounded-xl p-2.5 border border-[#8B7355] bg-[#F5EBD6] flex flex-col items-center gap-1">
                      <img src={ASSET_URLS.farmland} alt="農田" className="w-14 h-12 object-contain" />
                      <div className="text-xs font-bold text-[#3B2511]">近郊農田（×{feudal.farming?.farmlandCount ?? 0}）</div>
                      <img src={ASSET_URLS.farmer} alt="農民" className="w-5 h-6 object-contain" />
                    </div>

                    <div className="rounded-xl p-2.5 border border-[#8B7355] bg-[#F5EBD6] flex flex-col items-center gap-1">
                      <div className="flex gap-1">
                        <img src={ASSET_URLS.pig_farm} alt="豬場" className="w-10 h-10 object-contain" />
                        <img src={ASSET_URLS.chicken_coop} alt="雞舍" className="w-10 h-10 object-contain" />
                      </div>
                      <div className="text-xs font-bold text-[#3B2511]">畜牧區（豬{feudal.farming?.pigFarmCount ?? 0}・雞{feudal.farming?.chickenFarmCount ?? 0}）</div>
                    </div>

                    <div className="rounded-xl p-2.5 border border-[#8B7355] bg-[#F5EBD6] flex flex-col items-center gap-1">
                      <img src={ASSET_URLS.barracks} alt="兵營" className="w-14 h-12 object-contain" />
                      <div className="text-xs font-bold text-[#7F1D1D]">城防兵營（駐軍 {feudal.order.armyCount}）</div>
                      <img src={ASSET_URLS.soldier} alt="士兵" className="w-5 h-6 object-contain" />
                    </div>
                  </div>

                  {/* South City Gate */}
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <img src={ASSET_URLS.city_gate} alt="城門" className="w-12 h-9 object-contain" />
                    <span className="text-[11px] font-bold text-[#451A03]">南門大道（通往商隊與四州官道）</span>
                  </div>
                </div>
              </div>

              {/* City Governor & Military General Assignment (for non-capital cities) */}
              {!isCapitalSelected && selectedCity && onAssignCityLeader && (
                <div className="rounded-xl bg-[#1A1410] border border-[#C8A464]/35 p-3 space-y-2 text-xs">
                  <div className="font-bold text-[#FDE68A]">👑 地方軍政任命（分權可防叛變）</div>
                  {selectedCity.governorTalentId && selectedCity.governorTalentId === selectedCity.militaryGeneralTalentId && (
                    <div className="rounded bg-[#451A03] border border-[#F59E0B]/50 px-2 py-1 text-[#FDE047] text-[11px]">
                      ⚠️ 警示：目前由同一人兼任知府與統帥，私兵勢力將快速膨脹！
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[#D2BE9B] block">地方知府（文政稅收）</span>
                      <select
                        value={selectedCity.governorTalentId ?? ''}
                        onChange={(e) => onAssignCityLeader(selectedCity.id, 'governor', e.target.value || null)}
                        className="w-full rounded-lg bg-[#120E0D] border border-[#C8A464]/35 px-2 py-1.5 text-[#EFE3C8]"
                      >
                        <option value="">（暫缺）</option>
                        {market.hired.filter((t) => !t.arrested).map((t) => (
                          <option key={t.id} value={t.id}>{t.name}（忠{t.loyalty ?? 70}）</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#D2BE9B] block">駐軍統帥（兵權防禦）</span>
                      <select
                        value={selectedCity.militaryGeneralTalentId ?? ''}
                        onChange={(e) => onAssignCityLeader(selectedCity.id, 'general', e.target.value || null)}
                        className="w-full rounded-lg bg-[#120E0D] border border-[#C8A464]/35 px-2 py-1.5 text-[#EFE3C8]"
                      >
                        <option value="">（暫缺）</option>
                        {market.hired.filter((t) => !t.arrested).map((t) => (
                          <option key={t.id} value={t.id}>{t.name}（忠{t.loyalty ?? 70}）</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Layer 3: Palace Interior Map */}
          {layer === 'palace' && (
            <div className="space-y-3" data-testid="palace-interior-map">
              <div className="rounded-xl bg-[#F6E6C4] border-2 border-[#B45309] p-3 space-y-3 text-[#451A03]">
                <div className="flex items-center justify-center gap-2">
                  <img src={ASSET_URLS.emperor} alt="皇帝" className="w-10 h-12 object-contain" />
                  <div className="text-center">
                    <div className="text-sm font-bold">🏯 紫微皇宮・內廷平面圖（共 {PALACE_ROOM_SPECS.length} 處）</div>
                    <div className="text-[11px] text-[#78350F]">世界 → 皇宮 → 殿內分層瀏覽；太和朝堂／乾清寢宮支援 3D 試點</div>
                  </div>
                  <img src={ASSET_URLS.royal_guard} alt="禁軍" className="w-9 h-11 object-contain" />
                </div>

                {(
                  [
                    { label: '四大正殿與御苑', ids: ['throne', 'study', 'bedchamber', 'garden'] as PalaceRoomId[] },
                    { label: '偏殿・側殿・庭院・宮門', ids: ['courtyard', 'east_side_hall', 'west_side_hall', 'palace_gate', 'inner_courtyard'] as PalaceRoomId[] },
                    { label: '後廷生活・膳房・庫房・迴廊', ids: ['imperial_kitchen', 'treasury_vault', 'servants_quarters', 'west_corridor', 'east_corridor', 'south_corridor'] as PalaceRoomId[] },
                  ]
                ).map((group) => (
                  <div key={group.label} className="space-y-1.5">
                    <div className="text-[10.5px] font-bold text-[#78350F] border-b border-[#B45309]/25 pb-0.5">
                      {group.label}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {group.ids.map((id) => {
                        const spec = PALACE_ROOM_SPECS.find((s) => s.id === id);
                        if (!spec) return null;
                        const sub =
                          id === 'throne'
                            ? `待批奏摺 ${pendingMems.length} 份`
                            : id === 'study'
                              ? feudal.cabinet?.currentBrief
                                ? '有內閣總簡報待閱'
                                : '召內閣呈遞簡報'
                              : id === 'garden'
                                ? `在朝百官 ${market.hired.length} 位`
                                : spec.purpose.slice(0, 14);
                        return (
                          <button
                            key={spec.id}
                            type="button"
                            data-testid={`worldmap-enter-palace-${spec.id}`}
                            onClick={() => {
                              setPalaceRoom(spec.id);
                              if (onEnterPlayablePalaceRoom) {
                                onEnterPlayablePalaceRoom(spec.id);
                              } else if (onEnterPlayablePalace) {
                                onEnterPlayablePalace();
                              }
                            }}
                            className={`rounded-xl p-2 border text-left cursor-pointer hover:bg-[#FEF3C7] transition-colors ${
                              palaceRoom === spec.id ? 'bg-[#FDE68A] border-[#92400E] border-2' : 'bg-[#FFFBEB] border-[#D97706]/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold truncate">
                                {spec.icon} {spec.name}
                              </span>
                              {spec.supports3D && (
                                <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-[#92400E] text-[#FEF08A] shrink-0">
                                  3D
                                </span>
                              )}
                              {spec.isNewExpansion && !spec.supports3D && (
                                <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-[#15803D] text-white shrink-0">
                                  新
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#78350F] mt-0.5 truncate">{sub}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="rounded-xl bg-[#FFFBEB] border border-[#B45309]/40 p-3 text-xs space-y-2">
                  {palaceRoom === 'throne' && (
                    <>
                      <div className="font-bold">待御批奏摺（{pendingMems.length}）</div>
                      {pendingMems.length === 0 ? (
                        <div className="text-[#78350F]">今日百官無急奏，天下暫寧。</div>
                      ) : (
                        pendingMems.slice(0, 3).map((m) => (
                          <div key={m.id} className="rounded bg-[#FEF3C7] p-2">
                            <div className="font-bold">{m.title}</div>
                            <div className="text-[11px]">奏請：{m.proposerName} · 耗金 {m.costGold} / 糧 {m.costFood}</div>
                          </div>
                        ))
                      )}
                    </>
                  )}
                  {palaceRoom === 'study' && (
                    <>
                      <div className="font-bold">內閣總簡報</div>
                      {feudal.cabinet?.currentBrief ? (
                        <div className="space-y-1.5">
                          <div>{feudal.cabinet.currentBrief.summary}</div>
                          <div className="text-[11px] font-bold">{feudal.cabinet.currentBrief.recommendedAction}</div>
                          {onCabinetAction && (() => {
                            const briefPendingCount = feudal.cabinet!.currentBrief!.memorialIds.filter((mid) =>
                              pendingMems.some((m) => m.id === mid)
                            ).length;
                            return (
                              <div className="flex gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={briefPendingCount === 0}
                                  onClick={() => onCabinetAction('approve_brief')}
                                  className="px-3 py-1 rounded bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
                                >
                                  {briefPendingCount === 0 ? '無待批奏摺' : `一鍵準奏（${briefPendingCount}）`}
                                </button>
                                <button type="button" onClick={() => onCabinetAction('reject_brief')} className="px-3 py-1 rounded bg-[#991B1B] text-white font-bold cursor-pointer">駁回重擬</button>
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div>尚未彙編今日內閣簡報。</div>
                          {onCabinetAction && (
                            <button type="button" onClick={() => onCabinetAction('generate_brief')} className="px-3 py-1.5 rounded bg-[#B45309] text-white font-bold cursor-pointer">傳旨內閣擬稿</button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  {palaceRoom === 'bedchamber' && (
                    <div>皇宮四周重兵把守，夜間安全無虞（除非全國治安跌破 35%）。離開皇城出巡時，禁軍護衛亦將隨駕護衛。</div>
                  )}
                  {palaceRoom === 'garden' && (
                    <div className="space-y-1">
                      <div className="font-bold">在朝百官概覽</div>
                      {market.hired.slice(0, 6).map((t) => (
                        <div key={t.id} className="flex justify-between text-[11px] border-b border-[#D97706]/20 pb-0.5">
                          <span>{t.name}（{t.age ?? 40}歲）</span>
                          <span>忠誠 {t.loyalty ?? 70}% · 健康 {t.health ?? 90}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

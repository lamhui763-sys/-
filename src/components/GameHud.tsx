import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  BIOME_DEFINITIONS,
  canCraftWithSkills,
  CRAFT_ITEM_GUIDE_LIST,
  CRAFT_ITEM_GUIDES,
  EAST_LAGOON,
  ERA_DEFINITIONS,
  findOutpostAt,
  getBiomeAt,
  getDayPhase,
  getEnvironmentModifiers,
  getTerrainAt,
  ISLAND_CENTER_X,
  ISLAND_CENTER_Y,
  MAX_ADULT_POPULATION,
  PROFESSION_DEFINITIONS,
  SEASON_DEFINITIONS,
  WEST_OASIS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../shared/rules';
import type {
  BiomeId,
  CraftAction,
  Enemy,
  IslandState,
  MarriageProposal,
  Player,
  ResourceNode,
} from '../shared/types';
import {
  CrockMealIconSvg,
  DayClockDialSvg,
  FlintIconSvg,
  FlowerIconSvg,
  FoodIconSvg,
  GoldIconSvg,
  GrassIconSvg,
  HeartIconSvg,
  SanityIconSvg,
  StoneIconSvg,
  TwigsIconSvg,
  WaterIconSvg,
  WoodIconSvg,
} from './SvgIcons';

interface GameHudProps {
  island: IslandState;
  me: Player;
  nearestNode: ResourceNode | null;
  nearestPlayer: Player | null;
  nearestEnemy: Enemy | null;
  proposalsForMe: MarriageProposal[];
  notice: { level: 'info' | 'success' | 'error'; text: string } | null;
  muted: boolean;
  tribeOpen: boolean;
  skillOpen: boolean;
  civOpen: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onOpenGuide: () => void;
  onToggleTribe: () => void;
  onToggleSkills: () => void;
  onToggleCiv: () => void;
  onOpenSlaves: () => void;
  onToggleSailing: () => void;
  onClaimOutpost: (outpostId: string) => void;
  onCopyInvite: () => void;
  onGatherNearest: () => void;
  onAttackNearest: () => void;
  onCraft: (action: CraftAction) => void;
  onConsume: (item: 'food' | 'cooked' | 'salve' | 'water' | 'rest') => void;
  onSendChat: (text: string) => void;
  onChatFocusChange: (focused: boolean) => void;
}

type CraftTab = 'survival' | 'fire' | 'tools' | 'camp';

function StatDial({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ReactNode;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const r = 15;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center gap-0.5" title={`${label} ${clamped}%`}>
      <div className="relative w-10 h-10 flex items-center justify-center">
        <svg viewBox="0 0 38 38" className="w-10 h-10 -rotate-90" aria-hidden="true">
          <circle cx="19" cy="19" r={r} fill="#14100E" stroke="#362C27" strokeWidth="4" />
          <circle
            cx="19"
            cy="19"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeDasharray={`${dash} ${c}`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">{icon}</div>
      </div>
      <span className="font-mono-num text-[10px] leading-none text-[#EFE3C8] font-semibold">
        {clamped}
      </span>
      <span className="text-[9px] leading-none text-[#C4B28F]">{label}</span>
    </div>
  );
}

const MINIMAP_HALF_SPAN = 3800;
const MINIMAP_CENTER = 60;
const MINIMAP_R = 52;

function toMiniX(wx: number): number {
  return MINIMAP_CENTER + ((wx - ISLAND_CENTER_X) / MINIMAP_HALF_SPAN) * 50;
}

function toMiniY(wy: number): number {
  return MINIMAP_CENTER + ((wy - ISLAND_CENTER_Y) / MINIMAP_HALF_SPAN) * 50;
}

let cachedMinimapDataUrl: string | null = null;
function getMinimapTerrainImageUrl(): string | null {
  if (cachedMinimapDataUrl) return cachedMinimapDataUrl;
  if (typeof document === 'undefined') return null;

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const biomeRgb: Record<BiomeId, [number, number, number]> = {
    meadow: [74, 97, 62],
    forest: [45, 68, 47],
    savanna: [181, 155, 76],
    rocky: [118, 114, 107],
    marsh: [74, 60, 82],
    desert: [199, 155, 91],
    snow: [184, 204, 212],
    beach: [203, 184, 138],
    ocean: [15, 39, 48],
  };

  for (let py = 0; py < size; py++) {
    const wy = ISLAND_CENTER_Y + (((py + 0.5) / size) * 2 - 1) * MINIMAP_HALF_SPAN;
    for (let px = 0; px < size; px++) {
      const wx = ISLAND_CENTER_X + (((px + 0.5) / size) * 2 - 1) * MINIMAP_HALF_SPAN;
      const terrain = getTerrainAt(wx, wy);
      let rgb: [number, number, number];
      if (terrain === 'deep_sea') rgb = [15, 39, 48];
      else if (terrain === 'shallows') rgb = [30, 82, 94];
      else if (terrain === 'lagoon') rgb = [43, 122, 138];
      else rgb = biomeRgb[getBiomeAt(wx, wy)];

      const idx = (py * size + px) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedMinimapDataUrl = canvas.toDataURL('image/png');
  return cachedMinimapDataUrl;
}

function IslandMinimap({ island, me }: { island: IslandState; me: Player }) {
  const players = Object.values(island.players);
  const px = Math.max(10, Math.min(110, toMiniX(me.x)));
  const py = Math.max(10, Math.min(110, toMiniY(me.y)));
  const facingDeg = (me.facing * 180) / Math.PI;
  const biomeMeta = BIOME_DEFINITIONS[getBiomeAt(me.x, me.y)];
  const terrainImgUrl = useMemo(() => getMinimapTerrainImageUrl(), []);

  return (
    <div
      aria-label="島嶼圓形小地圖"
      data-testid="circular-minimap"
      className="hud-surface rounded-full p-1 pointer-events-auto self-start shrink-0 shadow-lg"
      title={`Perlin 群島海域 (${WORLD_WIDTH}×${WORLD_HEIGHT}) · 目前生態區：${biomeMeta.name} · 座標 (${Math.round(me.x)}, ${Math.round(me.y)})`}
    >
      <svg
        viewBox="0 0 120 120"
        className="w-[66px] h-[66px] md:w-[96px] md:h-[96px] rounded-full block"
      >
        <defs>
          <clipPath id="island-minimap-circle-clip">
            <circle cx={MINIMAP_CENTER} cy={MINIMAP_CENTER} r={MINIMAP_R} />
          </clipPath>
        </defs>

        {/* Outer Dark Parchment/Brass Dial Backing */}
        <circle cx={MINIMAP_CENTER} cy={MINIMAP_CENTER} r="58" fill="#171311" stroke="#D9C7A3" strokeWidth="2.2" />

        {/* Clipped Circular Perlin Biome & Archipelago Viewport */}
        <g clipPath="url(#island-minimap-circle-clip)">
          <circle cx={MINIMAP_CENTER} cy={MINIMAP_CENTER} r={MINIMAP_R} fill="#0F2730" />
          {terrainImgUrl && (
            <image
              href={terrainImgUrl}
              x={MINIMAP_CENTER - 50}
              y={MINIMAP_CENTER - 50}
              width="100"
              height="100"
              preserveAspectRatio="none"
            />
          )}

          {/* Outpost Ownership Markers */}
          {island.outposts.map((op) => {
            const ownedByUs = op.ownerIslandId === island.id;
            const isInd = op.isIndependent;
            return (
              <g key={op.id}>
                {isInd && (
                  <circle
                    cx={toMiniX(op.x)}
                    cy={toMiniY(op.y)}
                    r="5.5"
                    fill="none"
                    stroke="#EF4444"
                    strokeWidth="1.2"
                    className="animate-ping"
                  />
                )}
                <circle
                  cx={toMiniX(op.x)}
                  cy={toMiniY(op.y)}
                  r={isInd ? "3.8" : "2.6"}
                  fill={isInd ? '#EF4444' : ownedByUs ? '#52B788' : '#E2E8F0'}
                  stroke="#16110E"
                  strokeWidth="0.9"
                />
              </g>
            );
          })}

          {/* Base Landmarks (Shelter & Campfire/Lighthouse) */}
          {island.structures.shelterLevel > 0 && (
            <rect
              x={toMiniX(island.structures.shelterX) - 2.6}
              y={toMiniY(island.structures.shelterY) - 2.6}
              width="5.2"
              height="5.2"
              rx="1"
              fill="#B58954"
              stroke="#16110E"
              strokeWidth="0.8"
            />
          )}
          <circle
            cx={toMiniX(island.structures.campfireX)}
            cy={toMiniY(island.structures.campfireY)}
            r={island.structures.lighthouseBuilt ? 3.5 : 2.4}
            fill={island.structures.lighthouseBuilt ? '#FDE047' : island.structures.campfireLit ? '#F97316' : '#78716C'}
            stroke="#16110E"
            strokeWidth="0.8"
          />

          {/* Teammates & Spouse */}
          {players.map((p) => {
            if (p.id === me.id) return null;
            const isSpouse = me.spouseId === p.id;
            return (
              <circle
                key={p.id}
                cx={toMiniX(p.x)}
                cy={toMiniY(p.y)}
                r={isSpouse ? 2.6 : 2}
                fill={isSpouse ? '#F43F5E' : p.role === 'baby' ? '#FDE68A' : '#93C5FD'}
                stroke="#16110E"
                strokeWidth="0.7"
              />
            );
          })}

          {/* Local Player / Ship Marker */}
          <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)})`}>
            <circle r="5.5" fill={me.isSailing ? 'rgba(56, 189, 248, 0.35)' : 'rgba(246, 196, 69, 0.25)'} />
            <g transform={`rotate(${facingDeg.toFixed(1)})`}>
              <polygon
                points="5.5,0 -2,-2.6 -2,2.6"
                fill={me.isSailing ? '#38BDF8' : '#F6C445'}
                stroke="#16110E"
                strokeWidth="0.9"
              />
            </g>
            <circle r="2.6" fill={me.isSailing ? '#38BDF8' : '#F6C445'} stroke="#16110E" strokeWidth="0.9" />
          </g>
        </g>

        {/* Circular Compass Rim & Cardinal Ticks */}
        <circle cx={MINIMAP_CENTER} cy={MINIMAP_CENTER} r={MINIMAP_R} fill="none" stroke="#D9C7A3" strokeOpacity="0.6" strokeWidth="1.3" />
        <line x1={MINIMAP_CENTER} y1="3" x2={MINIMAP_CENTER} y2="8" stroke="#F6C445" strokeWidth="1.8" strokeLinecap="round" />
        <line x1={MINIMAP_CENTER} y1="112" x2={MINIMAP_CENTER} y2="117" stroke="#D9C7A3" strokeOpacity="0.5" strokeWidth="1.2" />
        <line x1="3" y1={MINIMAP_CENTER} x2="8" y2={MINIMAP_CENTER} stroke="#D9C7A3" strokeOpacity="0.5" strokeWidth="1.2" />
        <line x1="112" y1={MINIMAP_CENTER} x2="117" y2={MINIMAP_CENTER} stroke="#D9C7A3" strokeOpacity="0.5" strokeWidth="1.2" />
      </svg>
    </div>
  );
}

export const GameHud: React.FC<GameHudProps> = ({
  island,
  me,
  nearestNode,
  nearestPlayer,
  nearestEnemy,
  proposalsForMe,
  notice,
  muted,
  tribeOpen,
  skillOpen,
  civOpen,
  onToggleMute,
  onTogglePause,
  onOpenGuide,
  onToggleTribe,
  onToggleSkills,
  onToggleCiv,
  onOpenSlaves,
  onToggleSailing,
  onClaimOutpost,
  onCopyInvite,
  onGatherNearest,
  onAttackNearest,
  onCraft,
  onConsume,
  onSendChat,
  onChatFocusChange,
}) => {
  const [chatText, setChatText] = useState('');
  const [craftTab, setCraftTab] = useState<CraftTab>('survival');
  const [craftGuideOpen, setCraftGuideOpen] = useState(false);
  const [hoveredCraft, setHoveredCraft] = useState<CraftAction | null>(null);
  const [chatOpen, setChatOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  const [statusOpen, setStatusOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);
  const wasDesktopRef = useRef<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const population = Object.keys(island.players).length;
  const latestMsg = island.messages[island.messages.length - 1];
  const phase = getDayPhase(island.dayTime);
  const phaseLabel = phase === 'day' ? '白天' : phase === 'dusk' ? '黃昏' : '黑夜';
  const season = island.environment?.season ?? 'breeze';
  const seasonMeta = SEASON_DEFINITIONS[season];
  const envMods = getEnvironmentModifiers(season, phase);
  const currentBiome = BIOME_DEFINITIONS[getBiomeAt(me.x, me.y)];
  const currentEra = ERA_DEFINITIONS[island.civilization.era];
  const profMeta =
    me.profession && me.profession !== 'none' ? PROFESSION_DEFINITIONS[me.profession] : null;
  const nearbyOutpost = findOutpostAt(me.x, me.y, island.outposts)?.outpost ?? null;

  useEffect(() => {
    const onResize = () => {
      const isDesktop = window.innerWidth >= 768;
      // Only collapse when crossing from desktop to mobile width, so mobile virtual keyboards never close expanded chat
      if (wasDesktopRef.current && !isDesktop) {
        setChatOpen(false);
        setStatusOpen(false);
      }
      wasDesktopRef.current = isDesktop;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (chatOpen && chatListRef.current) {
      chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
    }
  }, [island.messages.length, chatOpen]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim());
    setChatText('');
  };

  const nodeLabel = (kind: ResourceNode['kind']) => {
    switch (kind) {
      case 'tree':
        return '砍伐常青樹 (+原木)';
      case 'coconut':
        return '採摘椰子 (+木/食/水)';
      case 'sapling':
        return '採集樹苗 (+樹枝)';
      case 'grass_tuft':
        return '收割草叢 (+乾草)';
      case 'flower':
        return '採摘野花 (+花瓣/+理智)';
      case 'berry':
        return '採集漿果 (+生食材)';
      case 'carrot':
        return '拔取野胡蘿蔔 (+生食材)';
      case 'cactus':
        return '採割沙漠仙人掌 (+食/+水/+花)';
      case 'mushroom':
        return '採摘林間蘑菇 (+食材/+花瓣/+理智)';
      case 'reeds':
        return '採割沼澤蘆葦 (+乾草/+樹枝/+花瓣)';
      case 'spring':
        return '取用淡泉 (+淡水)';
      case 'flint_deposit':
        return '撿取散落燧石 (+燧石/+石塊)';
      case 'rock':
        return '開鑿礦岩 (+石/燧石/鐵/金)';
      case 'iron_vein':
        return '開鑿褐鐵礦脈 (+鐵礦/+石/燧)';
      case 'coal_vein':
        return '開鑿深層煤層 (+煤炭/+石塊)';
      case 'ice_glacier':
        return '開採極地冰礦 (+淡水/+鐵/+石)';
      case 'gold_vein':
        return '開鑿金脈巨岩 (+金礦/+石/燧石)';
      case 'fish':
        return '海岸捕魚 (+生食材)';
    }
  };

  const enemyLabel = (kind: Enemy['kind']) => {
    switch (kind) {
      case 'spider':
        return '暗影蜘蛛';
      case 'hound':
        return '荒野獵犬';
      case 'tallbird':
        return '高腳鳥';
      case 'beefalo':
        return '皮弗婁牛';
      case 'tentacle':
        return '沼澤觸手';
      case 'crab':
        return '沙灘巨蟹';
      case 'shadow':
        return '暗影查理';
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-2 md:p-4">
      {/* Top Row: Left Clock + Vitality Dials & Right Tribe/Controls */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2">
        {/* Top-Left Collapsible Don't Starve Clock + Circular Vitality Cluster */}
        {statusOpen ? (
          <div
            data-testid="status-panel-expanded"
            className="hud-surface rounded-xl px-2.5 py-2 pointer-events-auto w-full md:w-auto md:max-w-[390px]"
          >
            <div className="flex items-center gap-2.5">
              <DayClockDialSvg day={island.day} dayTime={island.dayTime} className="w-12 h-12 shrink-0" />

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs md:text-sm font-bold text-[#EFE3C8] truncate">{me.name}</span>
                    <span className="text-[11px] text-[#D99B38] whitespace-nowrap">
                      {me.role === 'baby'
                        ? `BB (${Math.round(me.growth)}%)`
                        : me.gender === 'male'
                          ? '男'
                          : '女'}
                    </span>
                    {me.hasGarland && (
                      <span className="text-[10px] px-1 py-0.5 rounded bg-[#3A2229] text-[#F9A8D4] whitespace-nowrap">
                        花環
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] font-mono-num whitespace-nowrap ${
                        phase === 'night'
                          ? 'text-[#FCA5A5]'
                          : phase === 'dusk'
                            ? 'text-[#FDBA74]'
                            : 'text-[#F6C445]'
                      }`}
                    >
                      {phaseLabel} · {me.spouseName ? `♥ ${me.spouseName}` : '單身'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStatusOpen(false)}
                      aria-label="收合狀態欄"
                      aria-expanded={true}
                      className="text-[11px] text-[#C4B28F] hover:text-[#EFE3C8] bg-[#241D1A] hover:bg-[#322824] px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap"
                    >
                      收合
                    </button>
                  </div>
                </div>

              {/* 4 Circular Vitality Dials */}
              <div className="flex items-center justify-between gap-1.5">
                <StatDial
                  label="生命"
                  value={me.hp}
                  color="#C94A38"
                  icon={<HeartIconSvg className="w-4 h-4" />}
                />
                <StatDial
                  label="飽食"
                  value={me.hunger}
                  color="#D9822B"
                  icon={<FoodIconSvg className="w-4 h-4" />}
                />
                <StatDial
                  label="理智"
                  value={me.sanity}
                  color="#D99B38"
                  icon={<SanityIconSvg className="w-4 h-4" />}
                />
                <StatDial
                  label="飲水"
                  value={me.thirst}
                  color="#38A3C7"
                  icon={<WaterIconSvg className="w-4 h-4" />}
                />
              </div>
            </div>
          </div>

          {/* Compact Inventory Strip */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 pt-1.5 border-t border-[#D9C7A3]/15 text-[11px] font-mono-num text-[#EFE3C8]">
            <span className="flex items-center gap-0.5" title="原木">
              <WoodIconSvg className="w-3.5 h-3.5" />
              {me.inventory.wood}
            </span>
            <span className="flex items-center gap-0.5" title="樹枝">
              <TwigsIconSvg className="w-3.5 h-3.5" />
              {me.inventory.twigs}
            </span>
            <span className="flex items-center gap-0.5" title="乾草">
              <GrassIconSvg className="w-3.5 h-3.5" />
              {me.inventory.grass}
            </span>
            <span className="flex items-center gap-0.5" title="石塊">
              <StoneIconSvg className="w-3.5 h-3.5" />
              {me.inventory.stone}
            </span>
            <span className="flex items-center gap-0.5" title="燧石">
              <FlintIconSvg className="w-3.5 h-3.5" />
              {me.inventory.flint}
            </span>
            <span className="flex items-center gap-0.5 text-[#FCA5A5]" title="鐵礦">
              鐵{me.inventory.iron}
            </span>
            <span className="flex items-center gap-0.5 text-[#CBD5E1]" title="煤炭">
              煤{me.inventory.coal}
            </span>
            <span className="flex items-center gap-0.5" title="金礦">
              <GoldIconSvg className="w-3.5 h-3.5" />
              {me.inventory.gold}
            </span>
            <span className="flex items-center gap-0.5" title="花瓣">
              <FlowerIconSvg className="w-3.5 h-3.5" />
              {me.inventory.flowers}
            </span>
            <span className="flex items-center gap-0.5" title="生食材">
              <FoodIconSvg className="w-3.5 h-3.5" />
              {me.inventory.food}
            </span>
            <span className="flex items-center gap-0.5 text-[#F6C445]" title="烹飪料理">
              <CrockMealIconSvg className="w-3.5 h-3.5" />
              {me.inventory.cookedFood}
            </span>
            {me.inventory.salve > 0 && (
              <span className="flex items-center gap-0.5 text-[#86EFAC]" title="草藥膏">
                藥膏 {me.inventory.salve}
              </span>
            )}
            <span className="flex items-center gap-0.5" title="淡水">
              <WaterIconSvg className="w-3.5 h-3.5" />
              {me.inventory.water}
            </span>
          </div>

          {/* 4-Skill Quick Mastery Bar + Active Season Modifier */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[#D9C7A3]/10 text-[10px] font-mono-num text-[#C4B28F]">
            <span className={envMods.skillXpMultipliers.foraging > 1.15 ? 'text-[#86EFAC] font-semibold' : ''}>
              採集 Lv.{me.skills?.foraging?.level ?? 1}
              {envMods.skillXpMultipliers.foraging > 1.1 ? ` +${Math.round((envMods.skillXpMultipliers.foraging - 1) * 100)}%` : ''}
            </span>
            <span className={envMods.skillXpMultipliers.mining > 1.15 ? 'text-[#F6C445] font-semibold' : ''}>
              採礦 Lv.{me.skills?.mining?.level ?? 1}
              {envMods.skillXpMultipliers.mining > 1.1 ? ` +${Math.round((envMods.skillXpMultipliers.mining - 1) * 100)}%` : ''}
            </span>
            <span className={envMods.skillXpMultipliers.crafting > 1.15 ? 'text-[#BAE6FD] font-semibold' : ''}>
              建築 Lv.{me.skills?.crafting?.level ?? 1}
              {envMods.skillXpMultipliers.crafting > 1.1 ? ` +${Math.round((envMods.skillXpMultipliers.crafting - 1) * 100)}%` : ''}
            </span>
            <span className={envMods.skillXpMultipliers.cooking > 1.15 ? 'text-[#FBCFE8] font-semibold' : ''}>
              烹飪 Lv.{me.skills?.cooking?.level ?? 1}
              {envMods.skillXpMultipliers.cooking > 1.1 ? ` +${Math.round((envMods.skillXpMultipliers.cooking - 1) * 100)}%` : ''}
            </span>
          </div>

          <div
            aria-label="島嶼環境狀態"
            title={`${seasonMeta.description} ｜ ${currentBiome.description}`}
            className="flex flex-wrap items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[#D9C7A3]/10 text-[10px] text-[#C4B28F]"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#FDE047] px-1.5 py-0.5 rounded bg-[#2A2013] border border-[#F6C445]/25">
                {currentEra.name}
              </span>
              {profMeta && (
                <span
                  className="font-bold px-1.5 py-0.5 rounded text-[#16110E]"
                  style={{ backgroundColor: profMeta.color }}
                >
                  {profMeta.name}
                </span>
              )}
              <span className="font-semibold" style={{ color: seasonMeta.accentColor }}>
                {seasonMeta.shortTag}
              </span>
              <span
                data-testid="current-biome-label"
                className="font-semibold px-1.5 py-0.5 rounded bg-[#14100E] border border-[#D9C7A3]/15"
                style={{ color: currentBiome.accentColor }}
              >
                {currentBiome.name}
              </span>
            </div>
            <span className="font-mono-num">
              資源 ×{envMods.respawnMultiplier} · 礦 ×{envMods.rockRespawnMultiplier}
            </span>
          </div>
        </div>
        ) : (
          <button
            type="button"
            onClick={() => setStatusOpen(true)}
            aria-label="展開狀態欄"
            aria-expanded={false}
            data-testid="status-panel-collapsed"
            className="hud-surface hover:bg-[#251E1B] rounded-xl px-2.5 py-1.5 pointer-events-auto w-full md:w-auto flex items-center justify-between gap-2 text-[11px] font-mono-num text-[#EFE3C8] cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <span className="font-bold text-[#F6C445] shrink-0">D{island.day}</span>
              <span className="text-[#FDE047] shrink-0">{currentEra.name}</span>
              <span className="text-[#FCA5A5] shrink-0">血 {Math.round(me.hp)}</span>
              <span className="text-[#FDBA74] shrink-0">食 {Math.round(me.hunger)}</span>
              <span className="text-[#7DD3FC] shrink-0">水 {Math.round(me.thirst)}</span>
              <span className="shrink-0" style={{ color: currentBiome.accentColor }}>
                {currentBiome.name}
              </span>
            </span>
            <span className="text-[#D99B38] font-semibold shrink-0 whitespace-nowrap">展開狀態</span>
          </button>
        )}

        {/* Top-Right Population, Utility Controls & Corner Circular Minimap */}
        <div className="flex flex-row items-start justify-between md:justify-end gap-1.5 md:gap-2 pointer-events-none w-full md:w-auto">
          <div className="flex-1 min-w-0 md:flex-initial flex flex-wrap items-center justify-start md:justify-end gap-1 md:gap-1.5 pointer-events-auto">
            <div className="hud-surface rounded-xl px-2.5 py-1.5 text-[11px] md:text-xs flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-[#D9C7A3] font-medium">{island.name}</span>
              <span aria-hidden="true" className="text-[#D9C7A3]/40">·</span>
              <span className="font-mono-num text-[#EFE3C8]">
                {population}/{MAX_ADULT_POPULATION}人
              </span>
              <span aria-hidden="true" className="text-[#D9C7A3]/40">·</span>
              <span className={population > MAX_ADULT_POPULATION ? 'text-[#F6C445]' : 'text-[#86EFAC]'}>
                {population > MAX_ADULT_POPULATION ? '限BB' : '可成人'}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCiv();
              }}
              data-testid="civ-open-btn"
              className={`px-2.5 py-1.5 rounded-xl text-[11px] md:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                civOpen
                  ? 'bg-[#355E72] border-2 border-[#38BDF8] text-white'
                  : 'hud-surface hover:bg-[#251E1B] text-[#7DD3FC]'
              }`}
            >
              文明航海 [C]
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSlaves();
              }}
              data-testid="slaves-open-btn"
              className="hud-surface hover:bg-[#251E1B] px-2.5 py-1.5 rounded-xl text-[11px] md:text-xs font-semibold text-[#FDE047] transition-colors cursor-pointer whitespace-nowrap"
            >
              奴隸所{island.civilization.slaves > 0 ? ` (${island.civilization.slaves})` : ''}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSkills();
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] md:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                skillOpen
                  ? 'bg-[#D99B38] border-2 border-[#F6C445] text-[#16110E]'
                  : 'hud-surface hover:bg-[#251E1B] text-[#F6C445]'
              }`}
            >
              技能專精 [K]
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleTribe();
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] md:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tribeOpen
                  ? 'bg-[#C94A38] border-2 border-[#F6C445] text-[#FFF8EB]'
                  : 'hud-surface hover:bg-[#251E1B] text-[#EFE3C8]'
              }`}
            >
              部落結婚{proposalsForMe.length > 0 ? ` (${proposalsForMe.length})` : ''}
            </button>

            <button
              type="button"
              onClick={onCopyInvite}
              className="hud-surface hover:bg-[#251E1B] px-2.5 py-1.5 rounded-xl text-[11px] md:text-xs font-medium text-[#D99B38] cursor-pointer whitespace-nowrap"
            >
              邀請聯機
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? '開啟聲音 [M]' : '靜音 [M]'}
              className="hud-surface hover:bg-[#251E1B] px-2 py-1.5 rounded-xl text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
            >
              {muted ? '靜音' : '音效'}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenGuide();
              }}
              aria-label="開啟生存指南 [H]"
              className="hud-surface hover:bg-[#251E1B] px-2 py-1.5 rounded-xl text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
            >
              規則
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="暫停遊戲 [P]"
              className="hud-surface hover:bg-[#251E1B] px-2 py-1.5 rounded-xl text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap"
            >
              暫停
            </button>
          </div>

          <IslandMinimap island={island} me={me} />
        </div>
      </div>

      {/* Independent Outpost Beacon Fire Warning Banner */}
      {island.outposts.some((op) => op.isIndependent) && (
        <div className="mx-auto pointer-events-auto px-4 py-2 rounded-xl bg-[#450A0A]/95 border-2 border-[#EF4444] text-[#FECACA] text-xs font-bold shadow-2xl flex items-center gap-2 animate-pulse">
          <span>🔥 警報：海域無人島燃起烽火！</span>
          {island.outposts
            .filter((op) => op.isIndependent)
            .map((op) => op.name)
            .join('、')}
          <span>已宣佈獨立叛變，請前往「文明航海 [C]」出兵鎮壓！</span>
        </div>
      )}

      {/* Transient Notice Toast */}
      {notice && (
        <div className="mx-auto pointer-events-none">
          <div
            role="status"
            className={`px-4 py-2 rounded-xl text-xs font-medium shadow-lg border ${
              notice.level === 'error'
                ? 'bg-[#450A0A]/95 border-[#F87171]/50 text-[#FECACA]'
                : notice.level === 'success'
                  ? 'bg-[#1D3526]/95 border-[#6EE7B7]/50 text-[#D1FAE5]'
                  : 'hud-surface-warm text-[#EFE3C8]'
            }`}
          >
            {notice.text}
          </div>
        </div>
      )}

      {/* Bottom Row: Collapsible Chat (Left) + Categorized Don't Starve Craft Dock (Right) */}
      <div className="flex flex-col md:flex-row items-stretch md:items-end justify-between gap-2">
        {/* Bottom-Left Collapsible Real-Time Chat */}
        <div className="pointer-events-auto w-full md:w-[320px] shrink-0">
          {chatOpen ? (
            <div data-testid="chat-expanded-box" className="hud-surface rounded-xl p-2 flex flex-col">
              <div className="flex items-center justify-between pb-1 mb-1 border-b border-[#D9C7A3]/15">
                <span className="text-[11px] font-medium text-[#D99B38]">
                  島嶼對話 · 可輸入 <span className="text-[#7DD3FC]">@AI</span> 派令
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onChatFocusChange(false);
                    setChatOpen(false);
                  }}
                  aria-label="收合對話框"
                  className="text-[11px] text-[#C4B28F] hover:text-[#EFE3C8] px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap"
                >
                  收合
                </button>
              </div>
              <div ref={chatListRef} className="h-24 overflow-y-auto custom-scroll space-y-1 text-xs pr-1 mb-1.5">
                {island.messages.slice(-18).map((m) => (
                  <div key={m.id} className="leading-snug">
                    {m.kind === 'chat' ? (
                      <>
                        <span className="font-semibold text-[#D99B38]">
                          {m.senderName}（{m.senderRole === 'baby' ? 'BB' : m.senderGender === 'male' ? '男' : '女'}）：
                        </span>
                        <span className="text-[#EFE3C8]">{m.text}</span>
                      </>
                    ) : m.kind === 'ai' ? (
                      <div className="rounded bg-[#11202B] border border-[#38BDF8]/30 px-1.5 py-0.5">
                        <span className="font-bold text-[#7DD3FC]">🤖 {m.senderName}：</span>
                        <span className="text-[#E0F2FE]">{m.text}</span>
                      </div>
                    ) : (
                      <span
                        className={
                          m.kind === 'wedding'
                            ? 'text-[#FDA4AF]'
                            : m.kind === 'birth'
                              ? 'text-[#F6C445]'
                              : m.kind === 'history'
                                ? 'text-[#FDE047] font-semibold'
                                : m.kind === 'war'
                                  ? 'text-[#FCA5A5] font-semibold'
                                  : m.kind === 'environment'
                                    ? 'text-[#7DD3FC]'
                                    : m.kind === 'skill'
                                      ? 'text-[#FDE047]'
                                      : m.kind === 'coop'
                                        ? 'text-[#86EFAC]'
                                        : 'text-[#A89B86]'
                        }
                      >
                        {m.text}
                      </span>
                    )}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleChatSubmit} className="flex gap-1.5">
                <input
                  ref={chatInputRef}
                  data-testid="chat-input"
                  type="text"
                  maxLength={160}
                  value={chatText}
                  onFocus={() => onChatFocusChange(true)}
                  onBlur={() => onChatFocusChange(false)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      e.currentTarget.blur();
                      onChatFocusChange(false);
                    }
                  }}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="輸入對話或 @AI 命令奴隸採果/建木屋…"
                  aria-label="部落對話輸入框"
                  className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#120E0D] border border-[#D9C7A3]/25 text-xs text-[#EFE3C8] placeholder:text-stone-500 focus:outline-none focus:border-[#D9822B] select-text"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  發送
                </button>
              </form>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setChatOpen(true);
                window.requestAnimationFrame(() => {
                  chatInputRef.current?.focus();
                });
              }}
              aria-label="展開對話框"
              className="hud-surface hover:bg-[#251E1B] rounded-xl px-3 py-1.5 w-full md:w-auto flex items-center justify-between gap-2 text-xs text-[#EFE3C8] cursor-pointer"
            >
              <span className="truncate text-left text-[#C4B28F]">
                {latestMsg
                  ? latestMsg.kind === 'chat'
                    ? `${latestMsg.senderName}：${latestMsg.text}`
                    : latestMsg.kind === 'ai'
                      ? `🤖 ${latestMsg.senderName}：${latestMsg.text}`
                      : latestMsg.text
                  : '尚無對話'}
              </span>
              <span className="text-[#D99B38] font-semibold shrink-0 whitespace-nowrap">展開對話</span>
            </button>
          )}
        </div>

        {/* Bottom-Center/Right Action & Categorized Don't Starve Crafting Dock */}
        <div className="flex flex-col items-center md:items-end gap-1.5 pointer-events-auto max-w-full">
          {(nearestNode || nearestEnemy || nearestPlayer || me.shipTier > 0 || nearbyOutpost) && (
            <div className="flex flex-wrap items-center justify-center md:justify-end gap-1.5">
              {me.shipTier > 0 && (
                <button
                  type="button"
                  onClick={onToggleSailing}
                  className="px-3 py-1.5 rounded-xl bg-[#1D4E66] hover:bg-[#256482] text-[#E0F2FE] font-bold text-xs border border-[#38BDF8]/50 shadow-md cursor-pointer whitespace-nowrap"
                >
                  {me.isSailing ? '[B] ⚓ 靠岸登陸' : '[B] ⛵ 登船出海'}
                </button>
              )}
              {nearbyOutpost && nearbyOutpost.ownerIslandId !== island.id && me.shipTier > 0 && (
                <button
                  type="button"
                  onClick={() => onClaimOutpost(nearbyOutpost.id)}
                  className="px-3 py-1.5 rounded-xl bg-[#2B4C35] hover:bg-[#345C3F] text-[#D1FAE5] font-bold text-xs border border-[#86EFAC]/45 shadow-md cursor-pointer whitespace-nowrap"
                >
                  🚩 攻佔「{nearbyOutpost.name}」
                </button>
              )}
              {nearestNode && nearestNode.amount > 0 && (
                <button
                  type="button"
                  onClick={onGatherNearest}
                  className="px-3 py-1.5 rounded-xl bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] font-bold text-xs border border-[#16110E] shadow-md cursor-pointer whitespace-nowrap"
                >
                  [E] {nodeLabel(nearestNode.kind)}（剩 {nearestNode.amount}）
                </button>
              )}
              {nearestEnemy && nearestEnemy.hp > 0 && (
                <button
                  type="button"
                  onClick={onAttackNearest}
                  className="px-3 py-1.5 rounded-xl bg-[#C94A38] hover:bg-[#DC5845] text-[#FFF8EB] font-bold text-xs border border-[#16110E] shadow-md cursor-pointer whitespace-nowrap"
                >
                  [Space] 攻擊{enemyLabel(nearestEnemy.kind)} (HP {nearestEnemy.hp})
                </button>
              )}
              {nearestPlayer && (
                <button
                  type="button"
                  onClick={onToggleTribe}
                  className="px-3 py-1.5 rounded-xl bg-[#355E72] hover:bg-[#41728A] text-white font-semibold text-xs border border-[#16110E] shadow-md cursor-pointer whitespace-nowrap"
                >
                  靠近「{nearestPlayer.name}」· 合作 / 結婚
                </button>
              )}
            </div>
          )}

          {/* Categorized Craft & Survival Bar */}
          <div
            onMouseLeave={() => setHoveredCraft(null)}
            className="hud-surface rounded-xl p-1.5 flex flex-col gap-1 max-w-full"
          >
            {craftGuideOpen ? (
              <div
                data-testid="craft-guide-drawer"
                className="w-full md:max-w-[740px] md:self-end rounded-lg bg-[#120E0D]/95 border border-[#D9C7A3]/25 p-2.5 max-h-44 overflow-y-auto custom-scroll space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#D9C7A3]/15">
                  <span className="text-[11px] font-bold text-[#F6C445]">
                    {craftTab === 'camp'
                      ? '科學 / 營地建築功能說明'
                      : craftTab === 'fire'
                        ? '照明 / 烹飪功能說明'
                        : craftTab === 'tools'
                          ? '工具 / 戰鬥裝備功能說明'
                          : '飲食 / 休息與隨身配件功能說明'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCraftGuideOpen(false)}
                    aria-label="收起建造功能說明"
                    className="text-[11px] text-[#C4B28F] hover:text-[#EFE3C8] px-1.5 py-0.5 rounded bg-[#241D1A] cursor-pointer"
                  >
                    收起
                  </button>
                </div>
                {craftTab === 'survival' && (
                  <p className="text-[11px] text-[#C4B28F] leading-snug">
                    快捷恢復：<strong className="text-[#F6C445]">[8] 料理</strong> (+48飽食/+15血/+12智)、<strong className="text-[#86EFAC]">[9] 草藥膏</strong> (+45血/+25智)、<strong className="text-[#EFE3C8]">[5] 生食</strong> (+24飽食)、<strong className="text-[#BAE6FD]">[6] 喝水</strong> (+36飲水)、<strong className="text-[#EFE3C8]">[7] 休息</strong>（靠近木屋/營火效果加倍）。
                  </p>
                )}
                {CRAFT_ITEM_GUIDE_LIST.filter((g) => g.category === craftTab).map((g) => (
                  <div key={g.id} className="text-[11px] leading-snug border-t border-[#D9C7A3]/10 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#EFE3C8]">{g.name}</span>
                      <span className="font-mono-num text-[10px] text-[#D99B38]">
                        {g.costLabel} · {g.unlockLabel}
                      </span>
                    </div>
                    <p className="text-[#C4B28F] mt-0.5">{g.summary}</p>
                  </div>
                ))}
              </div>
            ) : hoveredCraft && CRAFT_ITEM_GUIDES[hoveredCraft] ? (
              <div
                data-testid="craft-hover-tip"
                className="w-full md:max-w-[740px] md:self-end rounded-lg bg-[#120E0D]/90 border border-[#D99B38]/30 px-2.5 py-1 text-[11px] text-[#EFE3C8] leading-snug"
              >
                <span className="font-bold text-[#F6C445]">{CRAFT_ITEM_GUIDES[hoveredCraft].name}</span>
                <span className="text-[#D99B38] mx-1.5">({CRAFT_ITEM_GUIDES[hoveredCraft].unlockLabel})</span>
                <span className="text-[#C4B28F]">{CRAFT_ITEM_GUIDES[hoveredCraft].summary}</span>
              </div>
            ) : null}

            <div className="flex items-center gap-1 overflow-x-auto custom-scroll pb-0.5 border-b border-[#D9C7A3]/15">
              {(
                [
                  ['survival', '飲食 / 休息'],
                  ['fire', '照明 / 烹飪'],
                  ['tools', '工具 / 戰鬥'],
                  ['camp', '科學 / 營地'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setCraftTab(tabId)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    craftTab === tabId
                      ? 'bg-[#D99B38] text-[#16110E]'
                      : 'text-[#C4B28F] hover:text-[#EFE3C8]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCraftGuideOpen((v) => !v)}
                aria-label="顯示建造與道具功能說明"
                aria-expanded={craftGuideOpen}
                className={`ml-auto px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
                  craftGuideOpen
                    ? 'bg-[#355E72] border-[#93C5FD]/60 text-white'
                    : 'bg-[#241D1A] border-[#D9C7A3]/25 text-[#D99B38] hover:text-[#F6C445]'
                }`}
              >
                功能說明
              </button>
              {me.hasTorch && me.torchFuel > 0 && (
                <span className="pl-1.5 text-[10px] font-mono-num text-[#FDBA74] whitespace-nowrap shrink-0">
                  火把 {Math.round(me.torchFuel)}s
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto custom-scroll">
              {craftTab === 'survival' && (
                <>
                  <button
                    type="button"
                    onClick={() => onConsume('cooked')}
                    className="px-2 py-1.5 rounded-lg bg-[#3A221A] hover:bg-[#4E2D22] border border-[#D99B38]/40 text-[11px] md:text-xs text-[#F6C445] cursor-pointer whitespace-nowrap shrink-0"
                    title="享用烹飪料理 (+48 飽食 / +15 生命 / +12 理智)"
                  >
                    [8] 吃料理 ({me.inventory.cookedFood})
                  </button>
                  <button
                    type="button"
                    onClick={() => onConsume('salve')}
                    className="px-2 py-1.5 rounded-lg bg-[#1A3122] hover:bg-[#23432E] border border-[#52B788]/40 text-[11px] md:text-xs text-[#86EFAC] cursor-pointer whitespace-nowrap shrink-0"
                    title="塗抹草藥膏 (+45 生命 / +25 理智)"
                  >
                    [9] 藥膏 ({me.inventory.salve})
                  </button>
                  <button
                    type="button"
                    onClick={() => onConsume('food')}
                    className="px-2 py-1.5 rounded-lg bg-[#241D1A] hover:bg-[#322824] text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap shrink-0"
                    title="直接食用生食材 (+24 飽食)"
                  >
                    [5] 生食 ({me.inventory.food})
                  </button>
                  <button
                    type="button"
                    onClick={() => onConsume('water')}
                    className="px-2 py-1.5 rounded-lg bg-[#241D1A] hover:bg-[#322824] text-[11px] md:text-xs text-[#BAE6FD] cursor-pointer whitespace-nowrap shrink-0"
                    title="飲用淡水 (+36 飲水)"
                  >
                    [6] 喝水 ({me.inventory.water})
                  </button>
                  <button
                    type="button"
                    onClick={() => onConsume('rest')}
                    className="px-2 py-1.5 rounded-lg bg-[#241D1A] hover:bg-[#322824] text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap shrink-0"
                    title="休息恢復體力與理智"
                  >
                    [7] 休息
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('garland')}
                    onMouseEnter={() => setHoveredCraft('garland')}
                    onFocus={() => setHoveredCraft('garland')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'garland').ok
                        ? 'bg-[#361E26] hover:bg-[#492934] border-[#F9A8D4]/35 text-[#FBCFE8]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.garland.summary}
                  >
                    花環 (6花{canCraftWithSkills(me.skills, 'garland').ok ? '' : '·需採集Lv.3'})
                  </button>
                </>
              )}

              {craftTab === 'fire' && (
                <>
                  <button
                    type="button"
                    onClick={() => onCraft('torch')}
                    onMouseEnter={() => setHoveredCraft('torch')}
                    onFocus={() => setHoveredCraft('torch')}
                    className="px-2 py-1.5 rounded-lg bg-[#422715] hover:bg-[#57331C] border border-[#F97316]/45 text-[11px] md:text-xs text-[#FDBA74] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.torch.summary}
                  >
                    [4] 火把 (2草2枝)
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('campfire')}
                    onMouseEnter={() => setHoveredCraft('campfire')}
                    onFocus={() => setHoveredCraft('campfire')}
                    className="px-2 py-1.5 rounded-lg bg-[#3A2116] hover:bg-[#4E2C1D] border border-[#D9822B]/40 text-[11px] md:text-xs text-[#F6C445] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.campfire.summary}
                  >
                    [1] 營火 (3木2草)
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('fire_pit')}
                    onMouseEnter={() => setHoveredCraft('fire_pit')}
                    onFocus={() => setHoveredCraft('fire_pit')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'fire_pit').ok
                        ? 'bg-[#332721] hover:bg-[#45352D] border-[#D99B38]/40 text-[#EFE3C8]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.fire_pit.summary}
                  >
                    石頭火坑 (2木6石{canCraftWithSkills(me.skills, 'fire_pit').ok ? '' : '·需採礦Lv.2'})
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('crock_pot')}
                    onMouseEnter={() => setHoveredCraft('crock_pot')}
                    onFocus={() => setHoveredCraft('crock_pot')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'crock_pot').ok
                        ? 'bg-[#2B2528] hover:bg-[#3B3337] border-[#D9C7A3]/25 text-[#EFE3C8]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.crock_pot.summary}
                  >
                    {island.structures.crockPotBuilt
                      ? '烹飪鍋 ✓'
                      : `烹飪鍋 (5石3木3枝${canCraftWithSkills(me.skills, 'crock_pot').ok ? '' : '·需烹飪Lv.2'})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('cook_meal')}
                    onMouseEnter={() => setHoveredCraft('cook_meal')}
                    onFocus={() => setHoveredCraft('cook_meal')}
                    className="px-2 py-1.5 rounded-lg bg-[#3A221A] hover:bg-[#4E2D22] border border-[#F6C445]/40 text-[11px] md:text-xs text-[#F6C445] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.cook_meal.summary}
                  >
                    烹煮料理 (2食材)
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('feast_meal')}
                    onMouseEnter={() => setHoveredCraft('feast_meal')}
                    onFocus={() => setHoveredCraft('feast_meal')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'feast_meal').ok
                        ? 'bg-[#452418] hover:bg-[#5B2F20] border-[#F6C445]/50 text-[#FDE047]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.feast_meal.summary}
                  >
                    部落盛宴 (3食2花{canCraftWithSkills(me.skills, 'feast_meal').ok ? '' : '·需烹飪Lv.3'})
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('healing_salve')}
                    onMouseEnter={() => setHoveredCraft('healing_salve')}
                    onFocus={() => setHoveredCraft('healing_salve')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'healing_salve').ok
                        ? 'bg-[#1B3323] hover:bg-[#24452F] border-[#52B788]/45 text-[#86EFAC]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.healing_salve.summary}
                  >
                    草藥膏 (3花1石{canCraftWithSkills(me.skills, 'healing_salve').ok ? '' : '·需烹飪Lv.4'})
                  </button>
                </>
              )}

              {craftTab === 'tools' && (
                <>
                  <button
                    type="button"
                    onClick={() => onCraft('axe')}
                    onMouseEnter={() => setHoveredCraft('axe')}
                    onFocus={() => setHoveredCraft('axe')}
                    className="px-2 py-1.5 rounded-lg bg-[#252220] hover:bg-[#332F2C] text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.axe.summary}
                  >
                    {me.hasAxe ? '斧頭 ✓' : '斧頭 (2枝2燧)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('pickaxe')}
                    onMouseEnter={() => setHoveredCraft('pickaxe')}
                    onFocus={() => setHoveredCraft('pickaxe')}
                    className="px-2 py-1.5 rounded-lg bg-[#252220] hover:bg-[#332F2C] text-[11px] md:text-xs text-[#EFE3C8] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.pickaxe.summary}
                  >
                    {me.hasPickaxe ? '鶴嘴鎬 ✓' : '鶴嘴鎬 (2枝2燧)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('spear')}
                    onMouseEnter={() => setHoveredCraft('spear')}
                    onFocus={() => setHoveredCraft('spear')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'spear').ok
                        ? 'bg-[#3B1E1D] hover:bg-[#4F2827] border-[#C94A38]/50 text-[#FECACA]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.spear.summary}
                  >
                    {me.hasSpear
                      ? '長矛 ✓'
                      : `長矛 (2枝2草1燧${canCraftWithSkills(me.skills, 'spear').ok ? '' : '·需採礦Lv.2'})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('golden_gear')}
                    onMouseEnter={() => setHoveredCraft('golden_gear')}
                    onFocus={() => setHoveredCraft('golden_gear')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'golden_gear').ok
                        ? 'bg-[#3F2E14] hover:bg-[#553E1B] border-[#F6C445]/60 text-[#FDE047]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.golden_gear.summary}
                  >
                    {me.hasGoldenGear
                      ? '黃金戰矛 ✓'
                      : `黃金戰矛 (3枝3金2燧${canCraftWithSkills(me.skills, 'golden_gear').ok ? '' : '·需採礦Lv.3'})`}
                  </button>
                  <button
                    type="button"
                    onClick={onAttackNearest}
                    className="px-2 py-1.5 rounded-lg bg-[#C94A38] hover:bg-[#DC5845] text-[11px] md:text-xs text-[#FFF8EB] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    [Space] 揮動攻擊
                  </button>
                </>
              )}

              {craftTab === 'camp' && (
                <>
                  <button
                    type="button"
                    data-testid="craft-slave-camp-btn"
                    onClick={() => onCraft('slave_camp')}
                    onMouseEnter={() => setHoveredCraft('slave_camp')}
                    onFocus={() => setHoveredCraft('slave_camp')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      island.structures.slaveCampBuilt
                        ? 'bg-[#2B4C35] border-[#52B788]/50 text-[#D1FAE5]'
                        : 'bg-[#362B1A] hover:bg-[#4A3B23] border-[#D99B38]/60 text-[#FDE047]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.slave_camp.summary}
                  >
                    {island.structures.slaveCampBuilt ? '奴隸所 ✓ (每島1座)' : '奴隸所 (8木6石 · 每島1座)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('shelter')}
                    onMouseEnter={() => setHoveredCraft('shelter')}
                    onFocus={() => setHoveredCraft('shelter')}
                    className="px-2 py-1.5 rounded-lg bg-[#223526] hover:bg-[#2C4531] border border-[#52B788]/35 text-[11px] md:text-xs text-[#D1FAE5] cursor-pointer whitespace-nowrap shrink-0"
                    title={CRAFT_ITEM_GUIDES.shelter.summary}
                  >
                    [2] 木屋 Lv.{island.structures.shelterLevel} (10木4石)
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('science_machine')}
                    onMouseEnter={() => setHoveredCraft('science_machine')}
                    onFocus={() => setHoveredCraft('science_machine')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'science_machine').ok
                        ? 'bg-[#362B1A] hover:bg-[#4A3B23] border-[#EAB308]/45 text-[#FDE047]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.science_machine.summary}
                  >
                    {island.structures.scienceBuilt
                      ? '科學機器 ✓'
                      : `科學機器 (4木4石1金${canCraftWithSkills(me.skills, 'science_machine').ok ? '' : '·需建築Lv.3'})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('lighthouse')}
                    onMouseEnter={() => setHoveredCraft('lighthouse')}
                    onFocus={() => setHoveredCraft('lighthouse')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'lighthouse').ok
                        ? 'bg-[#423215] hover:bg-[#59441C] border-[#F6C445]/60 text-[#FDE047]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.lighthouse.summary}
                  >
                    {island.structures.lighthouseBuilt
                      ? '部落燈塔 ✓'
                      : `部落燈塔 (8木8石3金${canCraftWithSkills(me.skills, 'lighthouse').ok ? '' : '·需建築Lv.4'})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('water_collector')}
                    onMouseEnter={() => setHoveredCraft('water_collector')}
                    onFocus={() => setHoveredCraft('water_collector')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'water_collector').ok
                        ? 'bg-[#1A2D36] hover:bg-[#233C48] border-[#38A3C7]/35 text-[#BAE6FD]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.water_collector.summary}
                  >
                    [3] 集水器 (6木3石{canCraftWithSkills(me.skills, 'water_collector').ok ? '' : '·需建築Lv.2'})
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('fish_trap')}
                    onMouseEnter={() => setHoveredCraft('fish_trap')}
                    onFocus={() => setHoveredCraft('fish_trap')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'fish_trap').ok
                        ? 'bg-[#1A2D36] hover:bg-[#233C48] border-[#D99B38]/35 text-[#F6C445]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.fish_trap.summary}
                  >
                    漁網 (4枝3草{canCraftWithSkills(me.skills, 'fish_trap').ok ? '' : '·需採集Lv.2'})
                  </button>
                  <button
                    type="button"
                    onClick={() => onCraft('shipyard')}
                    onMouseEnter={() => setHoveredCraft('shipyard')}
                    onFocus={() => setHoveredCraft('shipyard')}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      canCraftWithSkills(me.skills, 'shipyard').ok
                        ? 'bg-[#1A2D3E] hover:bg-[#243E57] border-[#38BDF8]/45 text-[#7DD3FC]'
                        : 'bg-[#1C1614] border-[#D9C7A3]/15 text-[#A89B86]'
                    }`}
                    title={CRAFT_ITEM_GUIDES.shipyard.summary}
                  >
                    造船塢 Lv.{island.structures.shipyardLevel} (12木6石4鐵{canCraftWithSkills(me.skills, 'shipyard').ok ? '' : '·需建築Lv.2'})
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

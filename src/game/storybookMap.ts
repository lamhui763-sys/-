// Playable Storybook World Map geometry, terrain collision, and Chinese city coordinates
// Projects the 2048x1152 warm storybook world illustration cleanly onto a 3840x2160 (exact 16:9) walkable canvas.
import type { PalaceRoomId } from './palaceLayout';

export const STORYBOOK_WORLD_W = 3840;
export const STORYBOOK_WORLD_H = 2160;

export const STORYBOOK_MAP_IMAGE_URL =
  '/assets/aistudio/storybook_world_clean.jpg';

export type PlayableCityId =
  | 'capital'
  | 'city_qingzhou'
  | 'city_nanling'
  | 'city_yingzhou'
  | 'city_xijing';

export type StorybookTerrainKind =
  | 'palace_plaza'
  | 'city_road'
  | 'stone_bridge'
  | 'plains'
  | 'farmland'
  | 'forest'
  | 'hills'
  | 'desert'
  | 'oasis'
  | 'canal'
  | 'mountain'
  | 'ocean';

export interface StorybookCityDef {
  id: PlayableCityId;
  name: string;
  regionLabel: string;
  // Exact center of the city/palace in 3840x2160 storybook world coordinates
  x: number;
  y: number;
  // Exact center of the baked-in English ribbon on the 2048x1152 artwork (to paint over with opaque Chinese scroll)
  bannerX: number;
  bannerY: number;
  bannerW: number;
  bannerH: number;
  enterRadius: number;
  // World exit spawn when leaving city interior back onto the world map
  exitX: number;
  exitY: number;
  theme: 'capital' | 'plains' | 'mountain' | 'harbor' | 'oasis';
  accentColor: string;
  roofColor: string;
  groundColor: string;
  roadColor: string;
  wallColor: string;
  subtitle: string;
}

// Percentage helper so coordinates stay 100% locked to the 2048x1152 illustration
const px = (pct: number) => Math.round((pct / 100) * STORYBOOK_WORLD_W);
const py = (pct: number) => Math.round((pct / 100) * STORYBOOK_WORLD_H);

export const STORYBOOK_CITIES: ReadonlyArray<StorybookCityDef> = [
  {
    id: 'capital',
    name: '首府皇城',
    regionLabel: '王島中央',
    x: px(50.0),
    y: py(31.5),
    bannerX: px(50.0),
    bannerY: py(45.7),
    bannerW: 256,
    bannerH: 72,
    enterRadius: 210,
    exitX: px(50.0),
    exitY: py(41.5),
    theme: 'capital',
    accentColor: '#F59E0B',
    roofColor: '#D97706',
    groundColor: '#C8CFA0',
    roadColor: '#DFCFA9',
    wallColor: '#8B8175',
    subtitle: '金色宮殿・城牆四門・中央市集・皇室農牧莊園',
  },
  {
    id: 'city_qingzhou',
    name: '青州平原城',
    regionLabel: '東方青州平原',
    x: px(82.0),
    y: py(31.5),
    bannerX: px(81.8),
    bannerY: py(44.3),
    bannerW: 268,
    bannerH: 72,
    enterRadius: 195,
    exitX: px(74.8),
    exitY: py(34.0),
    theme: 'plains',
    accentColor: '#22C55E',
    roofColor: '#15803D',
    groundColor: '#BDD191',
    roadColor: '#E1D2AE',
    wallColor: '#7E8272',
    subtitle: '翠瓦城郭・沃野萬頃・大運河灌溉糧倉',
  },
  {
    id: 'city_nanling',
    name: '南嶺鎮遠城',
    regionLabel: '南方赤岩高地',
    x: px(42.6),
    y: py(79.0),
    bannerX: px(42.6),
    bannerY: py(89.4),
    bannerW: 268,
    bannerH: 72,
    enterRadius: 195,
    exitX: px(44.2),
    exitY: py(69.5),
    theme: 'mountain',
    accentColor: '#EF4444',
    roofColor: '#991B1B',
    groundColor: '#C9B39A',
    roadColor: '#D5C3AA',
    wallColor: '#6E5A4F',
    subtitle: '赤岩雄關・紅瓦堡壘・鎮守南疆要道',
  },
  {
    id: 'city_yingzhou',
    name: '瀛洲貿易港城',
    regionLabel: '西方海港大洲',
    x: px(10.5),
    y: py(46.0),
    bannerX: px(7.8),
    bannerY: py(55.5),
    bannerW: 286,
    bannerH: 72,
    enterRadius: 195,
    exitX: px(18.5),
    exitY: py(38.0),
    theme: 'harbor',
    accentColor: '#38BDF8',
    roofColor: '#1D4ED8',
    groundColor: '#C4CEB2',
    roadColor: '#DFD2B8',
    wallColor: '#6C7A89',
    subtitle: '藍頂海港・商船雲集・萬國貿易集市',
  },
  {
    id: 'city_xijing',
    name: '西境綠洲鎮',
    regionLabel: '西方沙漠綠洲',
    x: px(87.2),
    y: py(75.5),
    bannerX: px(87.2),
    bannerY: py(85.3),
    bannerW: 268,
    bannerH: 72,
    enterRadius: 185,
    exitX: px(81.5),
    exitY: py(72.0),
    theme: 'oasis',
    accentColor: '#EAB308',
    roofColor: '#B45309',
    groundColor: '#DFC58D',
    roadColor: '#EAD7AE',
    wallColor: '#A88E68',
    subtitle: '砂岩穹頂・椰棗碧泉・絲路商旅綠洲',
  },
];

export const STORYBOOK_CITY_MAP: Record<PlayableCityId, StorybookCityDef> = Object.fromEntries(
  STORYBOOK_CITIES.map((c) => [c.id, c])
) as Record<PlayableCityId, StorybookCityDef>;

// Direct palace hotspot inside the central capital wall on the world map
export const STORYBOOK_PALACE_POINT = { x: px(50.0), y: py(29.2), r: 105 };

interface RectZone {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

interface EllipseZone {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  label?: string;
}

// Clean walkable stone bridges connecting the central island and all four regions!
const WALKABLE_BRIDGES: ReadonlyArray<RectZone & { label: string }> = [
  { x1: px(59.0), y1: py(30.5), x2: px(75.0), y2: py(39.0), label: '青州長橋' },
  { x1: px(17.5), y1: py(32.0), x2: px(38.5), y2: py(40.0), label: '瀛洲跨海橋' },
  { x1: px(41.5), y1: py(57.0), x2: px(50.5), y2: py(73.5), label: '南嶺關石橋' },
  { x1: px(77.0), y1: py(56.5), x2: px(85.0), y2: py(72.5), label: '綠洲南橋' },
  { x1: px(72.5), y1: py(65.0), x2: px(84.5), y2: py(73.5), label: '沙洲拱橋' },
];

// Walkable island landmasses matching the 2048x1152 painted continents
const WALKABLE_LANDMASSES: ReadonlyArray<EllipseZone & { region: 'capital' | 'qingzhou' | 'nanling' | 'yingzhou' | 'xijing' }> = [
  { cx: px(49.5), cy: py(36.0), rx: px(19.0), ry: py(29.0), region: 'capital' },
  { cx: px(83.0), cy: py(34.5), rx: px(15.5), ry: py(28.5), region: 'qingzhou' },
  { cx: px(42.0), cy: py(79.5), rx: px(25.0), ry: py(19.5), region: 'nanling' },
  { cx: px(12.5), cy: py(39.5), rx: px(11.5), ry: py(28.5), region: 'yingzhou' },
  { cx: px(85.0), cy: py(79.0), rx: px(14.5), ry: py(18.0), region: 'xijing' },
];

// Snow & volcanic mountain peak blockers (real collision!)
export const STORYBOOK_MOUNTAINS: ReadonlyArray<EllipseZone & { name: string }> = [
  { cx: px(77.5), cy: py(7.0), rx: px(5.0), ry: py(6.5), name: '青州北雪山' },
  { cx: px(13.5), cy: py(15.5), rx: px(4.5), ry: py(7.0), name: '瀛洲冰峰' },
  { cx: px(30.5), cy: py(69.5), rx: px(5.0), ry: py(8.5), name: '南嶺赤岩峰' },
  { cx: px(27.5), cy: py(83.5), rx: px(4.2), ry: py(6.5), name: '烈焰火山脊' },
  { cx: px(94.5), cy: py(66.5), rx: px(4.0), ry: py(5.5), name: '荒漠赤崖' },
];

// Canals & inland rivers (slow wading slightly, boost farming & trade!)
const STORYBOOK_CANAL_ZONES: ReadonlyArray<RectZone> = [
  { x1: px(48.3), y1: py(42.0), x2: px(51.4), y2: py(63.0) }, // Central capital south canal
  { x1: px(80.6), y1: py(42.0), x2: px(83.6), y2: py(61.0) }, // Qingzhou south canal
];

// Farmland painted zones
const STORYBOOK_FARMLAND_ZONES: ReadonlyArray<EllipseZone> = [
  { cx: px(49.5), cy: py(52.0), rx: px(10.5), ry: py(9.0) }, // South capital irrigated fields
  { cx: px(74.5), cy: py(24.0), rx: px(5.5), ry: py(9.0) },  // Qingzhou NW fields
  { cx: px(77.0), cy: py(49.0), rx: px(5.0), ry: py(8.0) },  // Qingzhou SW fields
  { cx: px(91.0), cy: py(40.0), rx: px(4.5), ry: py(6.0) },  // Qingzhou E wheat
  { cx: px(50.0), cy: py(75.5), rx: px(5.5), ry: py(6.5) },  // Nanling fields
];

// Road corridors linking bridges and city gates (speed bonus!)
const STORYBOOK_ROAD_ZONES: ReadonlyArray<RectZone> = [
  { x1: px(47.0), y1: py(31.5), x2: px(60.5), y2: py(36.5) }, // Capital east road
  { x1: px(37.5), y1: py(32.5), x2: px(45.5), y2: py(37.5) }, // Capital west road
  { x1: px(73.5), y1: py(31.0), x2: px(82.0), y2: py(35.5) }, // Qingzhou gate road
  { x1: px(42.5), y1: py(45.5), x2: px(52.0), y2: py(59.0) }, // Capital south avenue
  { x1: px(10.5), y1: py(35.0), x2: px(20.0), y2: py(45.0) }, // Yingzhou harbor road
];

function inRect(x: number, y: number, r: RectZone): boolean {
  return x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2;
}

function inEllipse(x: number, y: number, e: EllipseZone): boolean {
  const dx = (x - e.cx) / e.rx;
  const dy = (y - e.cy) / e.ry;
  return dx * dx + dy * dy <= 1.0;
}

export interface StorybookTerrainInfo {
  kind: StorybookTerrainKind;
  label: string;
  speedMult: number;
  walkable: boolean;
  effectText: string;
}

export function getStorybookTerrainAt(x: number, y: number): StorybookTerrainInfo {
  // 1. Stone bridges ALWAYS walkable & fast
  for (const br of WALKABLE_BRIDGES) {
    if (inRect(x, y, br)) {
      return { kind: 'stone_bridge', label: br.label, speedMult: 1.25, walkable: true, effectText: '跨海石橋・行軍移速 +25%' };
    }
  }

  // 2. Mountains block walking
  for (const mt of STORYBOOK_MOUNTAINS) {
    if (inEllipse(x, y, mt)) {
      return { kind: 'mountain', label: mt.name, speedMult: 0, walkable: false, effectText: '高山峻嶺阻擋・請沿山麓或橋樑繞行' };
    }
  }

  // 3. Central palace plaza
  if (Math.hypot((x - STORYBOOK_CITIES[0].x) / 1.15, y - STORYBOOK_CITIES[0].y) <= 210) {
    return { kind: 'palace_plaza', label: '首府皇城御道', speedMult: 1.2, walkable: true, effectText: '城牆內安全・移速 +20%' };
  }

  // 4. Canals / waterways (wade slightly slower, boosts farming & transport)
  for (const cz of STORYBOOK_CANAL_ZONES) {
    if (inRect(x, y, cz)) {
      return { kind: 'canal', label: '漕運大運河', speedMult: 0.78, walkable: true, effectText: '運河灌溉 +22% · 商旅運輸通航' };
    }
  }

  // 5. Roads
  for (const rz of STORYBOOK_ROAD_ZONES) {
    if (inRect(x, y, rz)) {
      return { kind: 'city_road', label: '官道驛路', speedMult: 1.2, walkable: true, effectText: '官道平坦・移速 +20%' };
    }
  }

  // 6. Farmland
  for (const fm of STORYBOOK_FARMLAND_ZONES) {
    if (inEllipse(x, y, fm)) {
      return { kind: 'farmland', label: '灌溉良田', speedMult: 0.96, walkable: true, effectText: '沃土農耕區・可收穫糧食' };
    }
  }

  // 7. Landmasses by biome
  for (const lm of WALKABLE_LANDMASSES) {
    if (inEllipse(x, y, lm)) {
      if (lm.region === 'xijing') {
        if (Math.hypot(x - STORYBOOK_CITIES[4].x, y - STORYBOOK_CITIES[4].y) <= 185) {
          return { kind: 'oasis', label: '綠洲碧泉鎮', speedMult: 1.08, walkable: true, effectText: '綠洲商驛・水源充沛' };
        }
        return { kind: 'desert', label: '西境沙海', speedMult: 0.88, walkable: true, effectText: '沙地略緩・宜循綠洲商道行進' };
      }
      if (lm.region === 'nanling') {
        return { kind: 'hills', label: '南嶺丘陵高地', speedMult: 0.9, walkable: true, effectText: '丘陵守防 +18% · 採礦 +20%' };
      }
      if (lm.region === 'yingzhou') {
        return { kind: 'plains', label: '瀛洲港灣翠野', speedMult: 1.0, walkable: true, effectText: '海港貿易重鎮・可遠航商運' };
      }
      if (lm.region === 'qingzhou') {
        return { kind: 'plains', label: '青州肥沃平原', speedMult: 1.05, walkable: true, effectText: '沃野平原・最適農耕興城' };
      }
      return { kind: 'plains', label: '王島綠野', speedMult: 1.0, walkable: true, effectText: '首府郊野・夜間留意山賊' };
    }
  }

  return { kind: 'ocean', label: '外海航道', speedMult: 0, walkable: false, effectText: '深海阻隔・請由石橋渡海往返各州' };
}

export function clampStorybookPosition(
  nextX: number,
  nextY: number,
  prevX: number,
  prevY: number
): { x: number; y: number; blockedBy?: StorybookTerrainInfo } {
  const cx = Math.max(90, Math.min(STORYBOOK_WORLD_W - 90, nextX));
  const cy = Math.max(90, Math.min(STORYBOOK_WORLD_H - 90, nextY));
  const info = getStorybookTerrainAt(cx, cy);
  if (info.walkable) return { x: cx, y: cy };

  // Try sliding cleanly along X or Y axis so walking against mountains/coastlines feels smooth!
  const tryX = getStorybookTerrainAt(cx, prevY);
  if (tryX.walkable) return { x: cx, y: prevY, blockedBy: info };
  const tryY = getStorybookTerrainAt(prevX, cy);
  if (tryY.walkable) return { x: prevX, y: cy, blockedBy: info };

  return { x: prevX, y: prevY, blockedBy: info };
}

// Route helper: walking from Capital to Qingzhou crosses East Stone Bridge at y≈34.5%
export const STORYBOOK_LANDMARKS = [
  { id: 'capital_farm', name: '皇城南郊農田', x: px(49.5), y: py(52.0), kind: 'farm' as const },
  { id: 'capital_harbor', name: '王島渡口市集', x: px(37.5), y: py(48.0), kind: 'market' as const },
  { id: 'east_bridge', name: '青州長橋', x: px(66.8), y: py(34.5), kind: 'bridge' as const },
  { id: 'west_bridge', name: '瀛洲跨海橋', x: px(28.5), y: py(36.0), kind: 'bridge' as const },
  { id: 'south_bridge', name: '南嶺關石橋', x: px(45.8), y: py(65.0), kind: 'bridge' as const },
  { id: 'oasis_bridge', name: '沙洲拱橋', x: px(78.5), y: py(69.0), kind: 'bridge' as const },
  { id: 'bandit_camp', name: '南嶺山賊寨', x: px(33.5), y: py(62.5), kind: 'bandit' as const },
  { id: 'nw_fort', name: '鎮北哨堡', x: px(38.0), y: py(21.0), kind: 'fort' as const },
];

export const STORYBOOK_EXPORT_START = {
  x: px(50.0),
  y: py(40.5), // Standing just outside the southern gate of the golden capital palace!
};

export function findNearbyCityOnWorld(x: number, y: number): StorybookCityDef | null {
  for (const city of STORYBOOK_CITIES) {
    if (Math.hypot(x - city.x, y - city.y) <= city.enterRadius) {
      return city;
    }
  }
  return null;
}

export function findClickedCityOnWorld(worldX: number, worldY: number): StorybookCityDef | null {
  // Check exact banner clicks first (generous touch area)
  for (const city of STORYBOOK_CITIES) {
    if (
      Math.abs(worldX - city.bannerX) <= city.bannerW * 0.62 &&
      Math.abs(worldY - city.bannerY) <= city.bannerH * 0.8
    ) {
      return city;
    }
  }
  for (const city of STORYBOOK_CITIES) {
    if (Math.hypot(worldX - city.x, worldY - city.y) <= city.enterRadius * 1.15) {
      return city;
    }
  }
  return null;
}

/**
 * Multi-waypoint walking path across painted roads, canals & stone bridges
 * so walking from 首府皇城 to ANY of the 4 surrounding cities never gets stuck at the ocean edge.
 */
export function getStorybookCityRoute(
  fromX: number,
  fromY: number,
  targetCityId: PlayableCityId
): Array<{ x: number; y: number }> {
  const target = STORYBOOK_CITY_MAP[targetCityId];
  const nearCapital = fromX >= px(32) && fromX <= px(68) && fromY >= py(12) && fromY <= py(64);
  if (targetCityId === 'capital') {
    if (fromX < px(24)) {
      return [
        { x: px(19.5), y: py(36.0) },
        { x: px(37.5), y: py(35.5) },
        { x: target.x, y: target.y },
      ];
    }
    if (fromX > px(70) && fromY < py(60)) {
      return [
        { x: px(73.5), y: py(34.5) },
        { x: px(59.5), y: py(34.5) },
        { x: target.x, y: target.y },
      ];
    }
    if (fromY > py(62) && fromX <= px(68)) {
      return [
        { x: px(46.0), y: py(71.0) },
        { x: px(46.0), y: py(58.0) },
        { x: target.x, y: target.y },
      ];
    }
    if (fromX > px(70) && fromY >= py(60)) {
      return [
        { x: px(81.0), y: py(70.0) },
        { x: px(81.0), y: py(56.0) },
        { x: px(74.0), y: py(34.5) },
        { x: px(59.5), y: py(34.5) },
        { x: target.x, y: target.y },
      ];
    }
    return [{ x: target.x, y: target.y }];
  }

  if (!nearCapital) {
    // Route cleanly via capital hub if jumping cross-continent
    return [
      ...getStorybookCityRoute(fromX, fromY, 'capital'),
      ...getStorybookCityRoute(STORYBOOK_CITY_MAP.capital.x, STORYBOOK_CITY_MAP.capital.y, targetCityId),
    ];
  }

  if (targetCityId === 'city_qingzhou') {
    return [
      { x: px(59.8), y: py(34.5) }, // East capital road onto 青州長橋
      { x: px(74.2), y: py(34.5) }, // Off bridge onto Qingzhou road
      { x: target.x, y: target.y },
    ];
  }
  if (targetCityId === 'city_yingzhou') {
    return [
      { x: px(37.5), y: py(35.8) }, // West capital road onto 瀛洲跨海橋
      { x: px(19.0), y: py(36.0) }, // Off bridge onto Yingzhou harbor road
      { x: target.x, y: target.y },
    ];
  }
  if (targetCityId === 'city_nanling') {
    return [
      { x: px(46.2), y: py(57.8) }, // Capital south avenue onto 南嶺關石橋
      { x: px(45.5), y: py(71.5) }, // South bridge exit
      { x: target.x, y: target.y },
    ];
  }
  // city_xijing (SE desert oasis via 青州長橋 -> 綠洲南橋)
  return [
    { x: px(59.8), y: py(34.5) }, // East onto 青州長橋
    { x: px(74.2), y: py(34.5) }, // Qingzhou road
    { x: px(81.5), y: py(57.0) }, // South along Qingzhou farmland to 綠洲南橋
    { x: px(81.0), y: py(71.5) }, // Enter desert oasis coast
    { x: target.x, y: target.y },
  ];
}

// ============================================================
// Playable Walkable City Interior & Palace Interior Definitions
// ============================================================
export const CITY_INTERIOR_W = 1600;
export const CITY_INTERIOR_H = 1100;

export interface InteriorInteractable {
  id: string;
  label: string;
  hint: string;
  x: number;
  y: number;
  radius: number;
  action:
    | 'enter_palace'
    | 'open_market'
    | 'open_farm'
    | 'open_barracks'
    | 'open_housing'
    | 'open_memorials'
    | 'open_cabinet'
    | 'rest_palace'
    | 'talk_minister'
    | 'exit_to_world'
    | 'exit_to_city';
  talentId?: string;
}

export function getCityInteriorInteractables(city: StorybookCityDef): InteriorInteractable[] {
  const isCapital = city.id === 'capital';
  return [
    {
      id: 'city_palace',
      label: isCapital ? '金色皇宮' : `${city.name}官署`,
      hint: isCapital ? '進入皇宮內廷（朝堂・御書房・寢宮・御花園）' : '辦理地方政務與城防任命',
      x: 800,
      y: 235,
      radius: 130,
      action: isCapital ? 'enter_palace' : 'open_housing',
    },
    {
      id: 'city_housing_w',
      label: '西坊瓦頂民居',
      hint: '檢視戶籍、房屋等級與擴建民居',
      x: 340,
      y: 440,
      radius: 115,
      action: 'open_housing',
    },
    {
      id: 'city_market',
      label: '平準市集',
      hint: '實時買賣糧食、石材、木材、鐵礦與金幣',
      x: 1240,
      y: 440,
      radius: 125,
      action: 'open_market',
    },
    {
      id: 'city_farmland',
      label: '近郊農田與畜牧區',
      hint: '檢視農田、豬場、雞舍與收成天候',
      x: 340,
      y: 785,
      radius: 135,
      action: 'open_farm',
    },
    {
      id: 'city_barracks',
      label: '城防兵營',
      hint: '招募訓練步弓騎兵、檢視軍糧與防禦',
      x: 1250,
      y: 785,
      radius: 125,
      action: 'open_barracks',
    },
    {
      id: 'city_south_gate',
      label: '南門城樓（出城）',
      hint: `離開${city.name}，回到天下輿圖`,
      x: 800,
      y: 1005,
      radius: 95,
      action: 'exit_to_world',
    },
  ];
}

// ============================================================
// Grand Spacious Walkable Imperial Palace Interior (3200 x 1800, 16:9)
// Projects the attached 2048x1152 warm storybook palace artwork cleanly!
// Walking across wings genuinely takes ~5-7 seconds through corridors, stairs & bridges.
// ============================================================
export const PALACE_INTERIOR_W = 3200;
export const PALACE_INTERIOR_H = 1800;

export const PALACE_MAP_IMAGE_URL =
  '/assets/aistudio/palace_interior_empty_throne.jpg';

const ppx = (pct: number) => Math.round((pct / 100) * PALACE_INTERIOR_W);
const ppy = (pct: number) => Math.round((pct / 100) * PALACE_INTERIOR_H);

export const PALACE_SPAWN_POS = {
  x: ppx(50.0),
  y: ppy(46.5), // Central Marble Courtyard facing the grand stairs to 太和朝堂!
};

export interface PalaceRoomZone {
  id: PalaceRoomId;
  name: string;
  subtitle: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  labelX: number;
  labelY: number;
  walkTargetX: number;
  walkTargetY: number;
  floorColor: string;
  accent: string;
}

export const PALACE_ROOMS: ReadonlyArray<PalaceRoomZone> = [
  // New outer wings placed BEFORE wide overlapping rects so getPalaceRoomAt resolves specific rooms first!
  {
    id: 'palace_gate',
    name: '午門宮門',
    subtitle: '正南重門・禁軍值守・出入皇城',
    x1: ppx(52.0),
    y1: ppy(88.5),
    x2: ppx(69.0),
    y2: ppy(97.5),
    labelX: ppx(60.5),
    labelY: ppy(93.0),
    walkTargetX: ppx(60.5),
    walkTargetY: ppy(92.0),
    floorColor: '#C5B69B',
    accent: '#B91C1C',
  },
  {
    id: 'south_corridor',
    name: '南苑穿廊',
    subtitle: '貫通御花園與午門宮門之長廊',
    x1: ppx(52.0),
    y1: ppy(81.0),
    x2: ppx(69.0),
    y2: ppy(88.5),
    labelX: ppx(60.5),
    labelY: ppy(84.8),
    walkTargetX: ppx(60.5),
    walkTargetY: ppy(85.0),
    floorColor: '#CBB896',
    accent: '#9A3412',
  },
  {
    id: 'west_side_hall',
    name: '西側殿・司禮值房',
    subtitle: '司禮監批紅・奏摺謄錄・傳旨印信',
    x1: ppx(22.0),
    y1: ppy(16.0),
    x2: ppx(39.0),
    y2: ppy(28.0),
    labelX: ppx(30.5),
    labelY: ppy(21.5),
    walkTargetX: ppx(30.5),
    walkTargetY: ppy(22.5),
    floorColor: '#D4BC96',
    accent: '#7C2D12',
  },
  {
    id: 'east_side_hall',
    name: '東偏殿・議政閣',
    subtitle: '內閣商議・六部彙編・群臣候見',
    x1: ppx(61.5),
    y1: ppy(16.0),
    x2: ppx(78.5),
    y2: ppy(28.0),
    labelX: ppx(70.0),
    labelY: ppy(21.5),
    walkTargetX: ppx(70.0),
    walkTargetY: ppy(22.5),
    floorColor: '#D6BE96',
    accent: '#B45309',
  },
  {
    id: 'imperial_kitchen',
    name: '御膳房',
    subtitle: '禦廚大灶・藥膳御點・開爐備膳',
    x1: ppx(5.0),
    y1: ppy(5.0),
    x2: ppx(22.0),
    y2: ppy(19.0),
    labelX: ppx(13.5),
    labelY: ppy(12.0),
    walkTargetX: ppx(13.5),
    walkTargetY: ppy(13.0),
    floorColor: '#BFA788',
    accent: '#EA580C',
  },
  {
    id: 'treasury_vault',
    name: '內廷庫房',
    subtitle: '內帑金庫・糧囤重地・雙帳核對',
    x1: ppx(78.5),
    y1: ppy(5.0),
    x2: ppx(95.0),
    y2: ppy(19.0),
    labelX: ppx(86.8),
    labelY: ppy(12.0),
    walkTargetX: ppx(86.8),
    walkTargetY: ppy(13.0),
    floorColor: '#AE9D86',
    accent: '#CA8A04',
  },
  {
    id: 'inner_courtyard',
    name: '內廷後庭院',
    subtitle: '北翼古井・連通膳房庫房與廂房',
    x1: ppx(22.0),
    y1: ppy(4.0),
    x2: ppx(42.5),
    y2: ppy(14.5),
    labelX: ppx(32.0),
    labelY: ppy(9.2),
    walkTargetX: ppx(32.0),
    walkTargetY: ppy(10.0),
    floorColor: '#C2BA9F',
    accent: '#0F766E',
  },
  {
    id: 'servants_quarters',
    name: '敬事廂房',
    subtitle: '太監宮女住處・內廷起居・士氣考績',
    x1: ppx(59.0),
    y1: ppy(4.0),
    x2: ppx(78.5),
    y2: ppy(14.5),
    labelX: ppx(68.8),
    labelY: ppy(9.2),
    walkTargetX: ppx(68.8),
    walkTargetY: ppy(10.0),
    floorColor: '#CBB18D',
    accent: '#9333EA',
  },
  {
    id: 'throne',
    name: '太和朝堂',
    subtitle: '上朝・接見百官・御批奏摺',
    x1: ppx(39.0),
    y1: ppy(11.0),
    x2: ppx(61.5),
    y2: ppy(38.0),
    labelX: ppx(50.0),
    labelY: ppy(10.0),
    walkTargetX: ppx(50.0),
    walkTargetY: ppy(25.0),
    floorColor: '#EBD3A3',
    accent: '#D97706',
  },
  {
    id: 'study',
    name: '御書房',
    subtitle: '批閱稅糧・平準物價・東廠密報',
    x1: ppx(6.5),
    y1: ppy(25.0),
    x2: ppx(30.5),
    y2: ppy(60.0),
    labelX: ppx(18.5),
    labelY: ppy(22.5),
    walkTargetX: ppx(22.0),
    walkTargetY: ppy(43.5),
    floorColor: '#DFCCA5',
    accent: '#9A3412',
  },
  {
    id: 'bedchamber',
    name: '乾清寢宮',
    subtitle: '聖躬休養・今日結算',
    x1: ppx(69.5),
    y1: ppy(27.0),
    x2: ppx(95.5),
    y2: ppy(59.0),
    labelX: ppx(82.5),
    labelY: ppy(24.5),
    walkTargetX: ppx(81.5),
    walkTargetY: ppy(47.5),
    floorColor: '#E9D2BA',
    accent: '#BE185D',
  },
  {
    id: 'west_corridor',
    name: '西迴廊',
    subtitle: '通往御書房與花園',
    x1: ppx(29.0),
    y1: ppy(39.0),
    x2: ppx(40.5),
    y2: ppy(56.0),
    labelX: ppx(34.5),
    labelY: ppy(47.0),
    walkTargetX: ppx(36.0),
    walkTargetY: ppy(47.0),
    floorColor: '#D6BE96',
    accent: '#92400E',
  },
  {
    id: 'east_corridor',
    name: '東迴廊',
    subtitle: '通往乾清寢宮與花園',
    x1: ppx(60.5),
    y1: ppy(39.0),
    x2: ppx(72.0),
    y2: ppy(56.0),
    labelX: ppx(66.0),
    labelY: ppy(47.0),
    walkTargetX: ppx(65.5),
    walkTargetY: ppy(47.0),
    floorColor: '#D6BE96',
    accent: '#92400E',
  },
  {
    id: 'courtyard',
    name: '中央玉階庭院',
    subtitle: '連結四大殿閣之中樞廣場',
    x1: ppx(38.0),
    y1: ppy(38.0),
    x2: ppx(62.5),
    y2: ppy(55.5),
    labelX: ppx(50.0),
    labelY: ppy(41.0),
    walkTargetX: ppx(50.0),
    walkTargetY: ppy(47.0),
    floorColor: '#DEC9A4',
    accent: '#B45309',
  },
  {
    id: 'garden',
    name: '御花園',
    subtitle: '錦鯉池・飲茶亭・漫步休養',
    x1: ppx(18.0),
    y1: ppy(57.0),
    x2: ppx(85.0),
    y2: ppy(96.5),
    labelX: ppx(53.0),
    labelY: ppy(66.0),
    walkTargetX: ppx(53.0),
    walkTargetY: ppy(74.0),
    floorColor: '#BFD4A1',
    accent: '#15803D',
  },
];

// Walkable floor regions matching the painted isometric palace architecture (real corridors/doors/bridge!)
const PALACE_WALKABLE_RECTS: ReadonlyArray<RectZone> = [
  // 太和朝堂 main raised hall
  { x1: ppx(40.5), y1: ppy(13.0), x2: ppx(60.0), y2: ppy(39.0) },
  // Grand central marble courtyard + stairs
  { x1: ppx(34.0), y1: ppy(37.0), x2: ppx(67.5), y2: ppy(56.5) },
  // West corridor + steps up to 御書房
  { x1: ppx(26.0), y1: ppy(37.0), x2: ppx(38.5), y2: ppy(54.5) },
  // 御書房 wide interior
  { x1: ppx(9.0), y1: ppy(28.0), x2: ppx(29.5), y2: ppy(57.5) },
  // East corridor + steps up to 乾清寢宮
  { x1: ppx(63.0), y1: ppy(37.0), x2: ppx(74.5), y2: ppy(56.5) },
  // 乾清寢宮 wide interior
  { x1: ppx(70.5), y1: ppy(29.0), x2: ppx(93.5), y2: ppy(57.0) },
  // Southwest garden archway / stairs connecting 御書房 & courtyard down to 御花園
  { x1: ppx(29.5), y1: ppy(51.0), x2: ppx(42.5), y2: ppy(65.5) },
  // Southeast garden archway / stairs connecting 乾清寢宮 & courtyard down to 御花園
  { x1: ppx(58.0), y1: ppy(51.0), x2: ppx(74.0), y2: ppy(65.5) },
  // Main expansive 御花園 courtyard
  { x1: ppx(22.0), y1: ppy(60.5), x2: ppx(80.5), y2: ppy(94.5) },
  // South gate exit walkway (午門宮門)
  { x1: ppx(52.0), y1: ppy(88.0), x2: ppx(69.0), y2: ppy(97.5) },
  // Connected outer service wings & side halls (東偏殿/西側殿/後庭院/御膳房/庫房/敬事廂房)
  { x1: ppx(22.0), y1: ppy(16.0), x2: ppx(41.5), y2: ppy(29.0) },
  { x1: ppx(59.0), y1: ppy(16.0), x2: ppx(78.5), y2: ppy(29.0) },
  { x1: ppx(5.0), y1: ppy(5.0), x2: ppx(42.5), y2: ppy(19.0) },
  { x1: ppx(42.0), y1: ppy(4.0), x2: ppx(60.0), y2: ppy(11.5) },
  { x1: ppx(59.0), y1: ppy(4.0), x2: ppx(95.0), y2: ppy(19.0) },
];

// Koi pond water blockers (players MUST cross over the arched wooden bridge!)
export const PALACE_KOI_PONDS: ReadonlyArray<EllipseZone> = [
  { cx: ppx(33.5), cy: ppy(74.5), rx: ppx(5.2), ry: ppy(6.8) }, // NW pond lobe
  { cx: ppx(44.2), cy: ppy(85.0), rx: ppx(5.2), ry: ppy(5.8) }, // SE pond lobe
];

// Arched wooden bridge straight across the koi pond
const PALACE_GARDEN_BRIDGE: RectZone = {
  x1: ppx(33.5),
  y1: ppy(75.0),
  x2: ppx(44.0),
  y2: ppy(85.0),
};

// Divider wall corner directly separating central courtyard from garden (forces using SW/SE archways!)
const PALACE_DIVIDER_WALL_RECTS: ReadonlyArray<RectZone> = [
  { x1: ppx(42.5), y1: ppy(53.0), x2: ppx(58.0), y2: ppy(60.2) },
];

// ============================================================
// Real Physical Obstacles: Red Pillars, Furniture & Defensible Gates
// ============================================================
export interface PalaceCircleObstacle {
  id: string;
  label: string;
  x: number;
  y: number;
  r: number;
  kind: 'pillar' | 'brazier' | 'rock';
}

export interface PalaceRectObstacle {
  id: string;
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'throne' | 'desk' | 'shelf' | 'bed' | 'screen' | 'table';
}

export type PalaceGateId = 'wumen' | 'study_door' | 'bedchamber_door' | 'west_arch' | 'east_arch';

export interface PalaceGateDef {
  id: PalaceGateId;
  name: string;
  roomHint: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  maxHp: number;
  orientation: 'horizontal' | 'vertical';
}

export const PALACE_PILLARS: ReadonlyArray<PalaceCircleObstacle> = [
  // 太和朝堂 four grand crimson lacquer pillars flanking the dragon throne dais
  { id: 'pillar_throne_nw', label: '朝堂紅柱', x: ppx(43.2), y: ppy(16.8), r: 24, kind: 'pillar' },
  { id: 'pillar_throne_ne', label: '朝堂紅柱', x: ppx(56.8), y: ppy(16.8), r: 24, kind: 'pillar' },
  { id: 'pillar_throne_sw', label: '朝堂紅柱', x: ppx(42.2), y: ppy(29.8), r: 24, kind: 'pillar' },
  { id: 'pillar_throne_se', label: '朝堂紅柱', x: ppx(57.8), y: ppy(29.8), r: 24, kind: 'pillar' },
  // East/West corridor porch pillars
  { id: 'pillar_corridor_w', label: '迴廊紅柱', x: ppx(34.5), y: ppy(41.0), r: 18, kind: 'pillar' },
  { id: 'pillar_corridor_e', label: '迴廊紅柱', x: ppx(65.5), y: ppy(41.0), r: 18, kind: 'pillar' },
  // Garden rockery accent (central courtyard cauldron & garden stone censer removed — now open walkable paving)
  { id: 'rock_garden_c', label: '太湖石假山', x: ppx(62.8), y: ppy(73.2), r: 28, kind: 'rock' },
];

export const PALACE_FURNITURE_OBSTACLES: ReadonlyArray<PalaceRectObstacle> = [
  // Dragon screen behind the empty throne — pushed back so the throne cushion is fully walkable and clickable
  { id: 'furn_throne', label: '金龍屏風', x1: ppx(47.2), y1: ppy(10.5), x2: ppx(52.8), y2: ppy(12.8), kind: 'throne' },
  // Grand calligraphy desk in 御書房
  { id: 'furn_study_desk', label: '御書房龍案', x1: ppx(13.0), y1: ppy(38.0), x2: ppx(21.2), y2: ppy(44.2), kind: 'desk' },
  // Bookshelf along NW wall of 御書房
  { id: 'furn_study_shelf', label: '典籍書櫃', x1: ppx(9.0), y1: ppy(28.0), x2: ppx(18.8), y2: ppy(32.8), kind: 'shelf' },
  // Canopy dragon bed in 乾清寢宮
  { id: 'furn_bed', label: '乾清龍榻', x1: ppx(85.0), y1: ppy(35.0), x2: ppx(93.2), y2: ppy(46.8), kind: 'bed' },
  // Folding screen in 乾清寢宮
  { id: 'furn_screen', label: '山水屏風', x1: ppx(74.5), y1: ppy(29.0), x2: ppx(82.0), y2: ppy(33.2), kind: 'screen' },
  // Tea table inside 御花園 pavilion
  { id: 'furn_tea_table', label: '茶亭石桌', x1: ppx(71.5), y1: ppy(79.5), x2: ppx(76.2), y2: ppy(84.2), kind: 'table' },
];

export const PALACE_GATES: ReadonlyArray<PalaceGateDef> = [
  {
    id: 'wumen',
    name: '午門宮門',
    roomHint: '皇宮南正門（外城來襲必經）',
    x1: ppx(54.0),
    y1: ppy(90.5),
    x2: ppx(66.5),
    y2: ppy(92.8),
    cx: ppx(60.25),
    cy: ppy(91.65),
    maxHp: 600,
    orientation: 'horizontal',
  },
  {
    id: 'study_door',
    name: '御書房朱門',
    roomHint: '西迴廊 ↔ 御書房',
    x1: ppx(28.8),
    y1: ppy(39.0),
    x2: ppx(30.4),
    y2: ppy(53.0),
    cx: ppx(29.6),
    cy: ppy(46.0),
    maxHp: 320,
    orientation: 'vertical',
  },
  {
    id: 'bedchamber_door',
    name: '乾清宮朱門',
    roomHint: '東迴廊 ↔ 乾清寢宮',
    x1: ppx(69.8),
    y1: ppy(39.0),
    x2: ppx(71.4),
    y2: ppy(54.0),
    cx: ppx(70.6),
    cy: ppy(46.5),
    maxHp: 320,
    orientation: 'vertical',
  },
  {
    id: 'west_arch',
    name: '西花園拱門',
    roomHint: '西側庭院 ↔ 御花園',
    x1: ppx(31.2),
    y1: ppy(57.2),
    x2: ppx(41.8),
    y2: ppy(59.4),
    cx: ppx(36.5),
    cy: ppy(58.3),
    maxHp: 360,
    orientation: 'horizontal',
  },
  {
    id: 'east_arch',
    name: '東花園拱門',
    roomHint: '東側庭院 ↔ 御花園',
    x1: ppx(59.2),
    y1: ppy(57.2),
    x2: ppx(71.5),
    y2: ppy(59.4),
    cx: ppx(65.35),
    cy: ppy(58.3),
    maxHp: 360,
    orientation: 'horizontal',
  },
];

export const PALACE_GATE_MAP: Record<PalaceGateId, PalaceGateDef> = Object.fromEntries(
  PALACE_GATES.map((g) => [g.id, g])
) as Record<PalaceGateId, PalaceGateDef>;

export function getPalaceBlockerAt(
  x: number,
  y: number,
  closedGateIds?: ReadonlySet<PalaceGateId> | ReadonlyArray<PalaceGateId>,
  padding = 0
): string | null {
  const closedSet = closedGateIds
    ? closedGateIds instanceof Set
      ? closedGateIds
      : new Set(closedGateIds)
    : null;

  // 1. Check closed defensible gates first
  if (closedSet && closedSet.size > 0) {
    for (const g of PALACE_GATES) {
      if (!closedSet.has(g.id)) continue;
      if (x >= g.x1 - padding && x <= g.x2 + padding && y >= g.y1 - padding && y <= g.y2 + padding) {
        return `${g.name}（已關閉）`;
      }
    }
  }

  // 2. Red lacquer pillars / braziers / rocks
  for (const p of PALACE_PILLARS) {
    if (Math.hypot(x - p.x, y - p.y) < p.r + padding) {
      return p.label;
    }
  }

  // 3. Palace furniture (throne, desk, bookshelf, bed, screen, table)
  for (const f of PALACE_FURNITURE_OBSTACLES) {
    if (x >= f.x1 - padding && x <= f.x2 + padding && y >= f.y1 - padding && y <= f.y2 + padding) {
      return f.label;
    }
  }

  // 4. Arched garden bridge overrides koi pond collision
  if (inRect(x, y, PALACE_GARDEN_BRIDGE)) return null;

  // 5. Koi ponds block walking
  for (const pond of PALACE_KOI_PONDS) {
    if (inEllipse(x, y, pond)) return '御花園錦鯉池';
  }

  // 6. Divider wall separating central courtyard from garden
  for (const wall of PALACE_DIVIDER_WALL_RECTS) {
    if (inRect(x, y, wall)) return '御花園宮牆';
  }

  // 7. Must lie inside connected palace floors / corridors / stairs
  for (const rect of PALACE_WALKABLE_RECTS) {
    if (inRect(x, y, rect)) return null;
  }
  return '宮殿高牆';
}

export function isPalacePointWalkable(
  x: number,
  y: number,
  closedGateIds?: ReadonlySet<PalaceGateId> | ReadonlyArray<PalaceGateId>,
  padding = 0
): boolean {
  return getPalaceBlockerAt(x, y, closedGateIds, padding) === null;
}

export function clampPalacePosition(
  nextX: number,
  nextY: number,
  prevX: number,
  prevY: number,
  closedGateIds?: ReadonlySet<PalaceGateId> | ReadonlyArray<PalaceGateId>,
  padding = 0
): { x: number; y: number; blockedBy?: string } {
  const cx = Math.max(ppx(5.5), Math.min(ppx(94.5), nextX));
  const cy = Math.max(ppy(5.5), Math.min(ppy(96.5), nextY));
  const directBlock = getPalaceBlockerAt(cx, cy, closedGateIds, padding);
  if (!directBlock) return { x: cx, y: cy };

  // Smooth axis-sliding against walls, pillars, furniture, ponds & closed gates
  if (getPalaceBlockerAt(cx, prevY, closedGateIds, padding) === null) {
    return { x: cx, y: prevY, blockedBy: directBlock };
  }
  if (getPalaceBlockerAt(prevX, cy, closedGateIds, padding) === null) {
    return { x: prevX, y: cy, blockedBy: directBlock };
  }
  return { x: prevX, y: prevY, blockedBy: directBlock };
}

export function getPalaceRoomAt(x: number, y: number): PalaceRoomZone | null {
  for (const rm of PALACE_ROOMS) {
    if (x >= rm.x1 && x <= rm.x2 && y >= rm.y1 && y <= rm.y2) return rm;
  }
  return null;
}

export const PALACE_MINISTER_SPOTS: ReadonlyArray<{
  x: number;
  y: number;
  roleLabel: string;
}> = [
  // Ranked court rows in 太和朝堂
  { x: ppx(45.5), y: ppy(27.0), roleLabel: '朝堂左列' },
  { x: ppx(54.5), y: ppy(27.0), roleLabel: '朝堂右列' },
  { x: ppx(47.2), y: ppy(33.5), roleLabel: '御階左侍' },
  { x: ppx(52.8), y: ppy(33.5), roleLabel: '御階右侍' },
  // Active minister reporting at 御書房 desk!
  { x: ppx(22.2), y: ppy(44.5), roleLabel: '書房稟奏' },
  // Strolling informally in 御花園
  { x: ppx(58.5), y: ppy(77.5), roleLabel: '花園閒步' },
];

export function getPalaceInteractables(): InteriorInteractable[] {
  return [
    {
      id: 'palace_throne',
      label: '龍椅・太和朝堂',
      hint: '空置金龍寶座（可步入就座臨朝・御批奏摺與內閣簡報）',
      x: ppx(50.0),
      y: ppy(16.8),
      radius: 195,
      action: 'open_memorials',
    },
    {
      id: 'palace_study',
      label: '御案・御書房',
      hint: '查閱稅糧、平準物價、東廠密報與發令',
      x: ppx(18.5),
      y: ppy(41.5),
      radius: 185,
      action: 'open_cabinet',
    },
    {
      id: 'palace_bed',
      label: '龍床・乾清寢宮',
      hint: '休養聖躬・回復體力與查看今日結算',
      x: ppx(88.0),
      y: ppy(46.5),
      radius: 195,
      action: 'rest_palace',
    },
    {
      id: 'palace_pavilion',
      label: '飲茶亭・御花園',
      hint: '品茗散步・回復精神與非正式見官',
      x: ppx(72.5),
      y: ppy(79.5),
      radius: 185,
      action: 'rest_palace',
    },
    {
      id: 'palace_exit',
      label: '午門宮門（出宮）',
      hint: '步出皇宮，回到首府皇城街道',
      x: ppx(60.5),
      y: ppy(94.0),
      radius: 130,
      action: 'exit_to_city',
    },
  ];
}

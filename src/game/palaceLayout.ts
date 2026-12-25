// Complete 15-zone Imperial Palace Interior Blueprint (zero React/DOM deps)
// Drives: expanded palace inventory, dynamic room zoom & sprite scaling,
// bespoke 2.5D room detail views, 3-layer minimap (世 → 宮 → 殿), and Three.js 3D pilot rooms.

export type PalaceRoomId =
  | 'throne'
  | 'study'
  | 'bedchamber'
  | 'garden'
  | 'courtyard'
  | 'west_corridor'
  | 'east_corridor'
  | 'palace_gate'
  | 'east_side_hall'
  | 'west_side_hall'
  | 'inner_courtyard'
  | 'imperial_kitchen'
  | 'treasury_vault'
  | 'servants_quarters'
  | 'south_corridor';

export type PalaceRoomCategory = 'main' | 'wing' | 'court' | 'service' | 'corridor';

export type PalacePropKind =
  | 'throne'
  | 'dragon_screen'
  | 'pillar'
  | 'brazier'
  | 'carpet'
  | 'banner'
  | 'desk'
  | 'bookshelf'
  | 'scroll_rack'
  | 'bed'
  | 'screen'
  | 'tea_table'
  | 'table'
  | 'chair'
  | 'koi_pond'
  | 'bridge'
  | 'pavilion'
  | 'peach_tree'
  | 'rock'
  | 'bonsai'
  | 'stove'
  | 'pot_rack'
  | 'chopping_table'
  | 'gold_chest'
  | 'grain_sack'
  | 'ledger_desk'
  | 'bunk_bed'
  | 'wardrobe'
  | 'washbasin'
  | 'well'
  | 'gate_door'
  | 'weapon_rack'
  | 'lantern';

export interface PalaceRoomProp {
  id: string;
  label: string;
  miniLabel?: string;
  kind: PalacePropKind;
  // Normalized room floorplan coordinates (0..100 width, 0..100 height)
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  color: string;
  accent?: string;
}

export interface PalaceRoomDoor {
  id: string;
  label: string;
  targetRoomId: PalaceRoomId;
  // Normalized coordinates (0..100)
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'north' | 'south' | 'east' | 'west';
}

export interface PalaceRoomNpc {
  id: string;
  name: string;
  role: 'guard' | 'maid' | 'eunuch' | 'minister' | 'chef' | 'clerk';
  x: number; // 0..100
  y: number; // 0..100
  patrolDx?: number;
  patrolDy?: number;
  tint: string;
}

export type PalaceRoomAction =
  | 'throne'
  | 'study'
  | 'bedchamber'
  | 'garden'
  | 'inner_court'
  | 'defense'
  | 'kitchen_rest'
  | 'exit_city';

export interface PalaceRoomSpec {
  id: PalaceRoomId;
  name: string;
  shortName: string;
  icon: string;
  category: PalaceRoomCategory;
  isNewExpansion: boolean;
  subtitle: string;
  purpose: string;
  // Dynamic camera zoom & sprite scale (smaller rooms zoom in closer & show visibly bigger characters!)
  mapWalkZoomDesktop: number;
  mapWalkZoomMobile: number;
  mapSpriteScale: number;
  detailSpriteScale: number;
  detailWidth: number;
  detailHeight: number;
  // 3D Pilot flag (Three.js PBR walkable scenes)
  supports3D: boolean;
  floorColor: string;
  floorPattern: 'marble' | 'wood' | 'stone' | 'garden' | 'brick';
  wallColor: string;
  accent: string;
  primaryAction: PalaceRoomAction;
  primaryActionLabel: string;
  spawnX: number; // 0..100 in room detail view
  spawnY: number;
  props: ReadonlyArray<PalaceRoomProp>;
  doors: ReadonlyArray<PalaceRoomDoor>;
  npcs: ReadonlyArray<PalaceRoomNpc>;
}

export const PALACE_ROOM_SPECS: ReadonlyArray<PalaceRoomSpec> = [
  {
    id: 'throne',
    name: '太和朝堂',
    shortName: '朝堂',
    icon: '👑',
    category: 'main',
    isNewExpansion: false,
    subtitle: '上朝臨朝・空置金龍寶座・御批奏摺',
    purpose: '接見百官、御批奏摺與發布朝廷詔令（支援 3D 實景試點）',
    mapWalkZoomDesktop: 0.72,
    mapWalkZoomMobile: 0.56,
    mapSpriteScale: 1.24,
    detailSpriteScale: 1.38,
    detailWidth: 1120,
    detailHeight: 760,
    supports3D: true,
    floorColor: '#DFC79A',
    floorPattern: 'marble',
    wallColor: '#6F1D1B',
    accent: '#D97706',
    primaryAction: 'throne',
    primaryActionLabel: '御批奏摺',
    spawnX: 50,
    spawnY: 68,
    props: [
      { id: 't_carpet', label: '御道紅毯', kind: 'carpet', x: 50, y: 54, w: 22, h: 72, solid: false, color: '#8E1B1B', accent: '#E5B94B' },
      { id: 't_screen', label: '九龍屏風', miniLabel: '屏', kind: 'dragon_screen', x: 50, y: 12, w: 34, h: 7, solid: true, color: '#B47919', accent: '#FDE68A' },
      { id: 't_throne', label: '金龍寶座（空置可就座）', miniLabel: '龍椅', kind: 'throne', x: 50, y: 23, w: 18, h: 11, solid: false, color: '#D4A024', accent: '#FEF08A' },
      { id: 't_brazier_w', label: '青銅香爐', kind: 'brazier', x: 35, y: 26, w: 6, h: 6, solid: true, color: '#785020', accent: '#FB923C' },
      { id: 't_brazier_e', label: '青銅香爐', kind: 'brazier', x: 65, y: 26, w: 6, h: 6, solid: true, color: '#785020', accent: '#FB923C' },
      { id: 't_p1', label: '盤龍紅柱', kind: 'pillar', x: 22, y: 28, w: 6, h: 6, solid: true, color: '#8C1D18', accent: '#D97706' },
      { id: 't_p2', label: '盤龍紅柱', kind: 'pillar', x: 78, y: 28, w: 6, h: 6, solid: true, color: '#8C1D18', accent: '#D97706' },
      { id: 't_p3', label: '盤龍紅柱', kind: 'pillar', x: 22, y: 58, w: 6, h: 6, solid: true, color: '#8C1D18', accent: '#D97706' },
      { id: 't_p4', label: '盤龍紅柱', kind: 'pillar', x: 78, y: 58, w: 6, h: 6, solid: true, color: '#8C1D18', accent: '#D97706' },
      { id: 't_ban_w', label: '御旗', kind: 'banner', x: 10, y: 40, w: 5, h: 12, solid: true, color: '#991B1B', accent: '#FACC15' },
      { id: 't_ban_e', label: '御旗', kind: 'banner', x: 90, y: 40, w: 5, h: 12, solid: true, color: '#991B1B', accent: '#FACC15' },
    ],
    doors: [
      { id: 'td_south', label: '玉階庭院', targetRoomId: 'courtyard', x: 50, y: 94, w: 22, h: 7, side: 'south' },
      { id: 'td_west', label: '西側殿', targetRoomId: 'west_side_hall', x: 6, y: 50, w: 6, h: 18, side: 'west' },
      { id: 'td_east', label: '東偏殿', targetRoomId: 'east_side_hall', x: 94, y: 50, w: 6, h: 18, side: 'east' },
      { id: 'td_north', label: '內廷後庭', targetRoomId: 'inner_courtyard', x: 16, y: 8, w: 14, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'tn_g1', name: '殿前侍衛', role: 'guard', x: 32, y: 38, patrolDy: 6, tint: '#BAE6FD' },
      { id: 'tn_g2', name: '殿前侍衛', role: 'guard', x: 68, y: 38, patrolDy: 6, tint: '#BAE6FD' },
      { id: 'tn_e1', name: '司禮太監', role: 'eunuch', x: 40, y: 24, patrolDx: 2, tint: '#DDD6FE' },
      { id: 'tn_m1', name: '候朝重臣', role: 'minister', x: 34, y: 58, patrolDx: 3, tint: '#FDE68A' },
      { id: 'tn_m2', name: '候朝重臣', role: 'minister', x: 66, y: 58, patrolDx: -3, tint: '#FDE68A' },
    ],
  },
  {
    id: 'study',
    name: '御書房',
    shortName: '書房',
    icon: '📜',
    category: 'main',
    isNewExpansion: false,
    subtitle: '批閱稅糧・平準物價・東廠密報',
    purpose: '皇帝日常理政、查閱六部簡報與物價糧倉之書齋',
    mapWalkZoomDesktop: 0.98,
    mapWalkZoomMobile: 0.8,
    mapSpriteScale: 1.78,
    detailSpriteScale: 1.98,
    detailWidth: 780,
    detailHeight: 560,
    supports3D: false,
    floorColor: '#CFA978',
    floorPattern: 'wood',
    wallColor: '#5C2C18',
    accent: '#9A3412',
    primaryAction: 'study',
    primaryActionLabel: '查閱國政',
    spawnX: 52,
    spawnY: 74,
    props: [
      { id: 's_carpet', label: '書案錦氈', kind: 'carpet', x: 48, y: 50, w: 50, h: 40, solid: false, color: '#2F5563', accent: '#C8A464' },
      { id: 's_shelf1', label: '四庫書櫃', miniLabel: '書櫃', kind: 'bookshelf', x: 30, y: 12, w: 34, h: 10, solid: true, color: '#4A2B18', accent: '#EAB308' },
      { id: 's_shelf2', label: '典籍卷軸架', miniLabel: '卷架', kind: 'scroll_rack', x: 74, y: 13, w: 22, h: 9, solid: true, color: '#5A341E', accent: '#FEF3C7' },
      { id: 's_desk', label: '御案龍桌', miniLabel: '書桌', kind: 'desk', x: 46, y: 42, w: 32, h: 16, solid: true, color: '#5E341A', accent: '#FDE68A' },
      { id: 's_chair', label: '紫檀御椅', kind: 'chair', x: 46, y: 27, w: 12, h: 9, solid: false, color: '#78350F', accent: '#FACC15' },
      { id: 's_tea', label: '小茶几', miniLabel: '茶桌', kind: 'tea_table', x: 78, y: 60, w: 16, h: 14, solid: true, color: '#6E4223', accent: '#86EFAC' },
      { id: 's_bonsai', label: '青松盆景', kind: 'bonsai', x: 16, y: 74, w: 10, h: 10, solid: true, color: '#166534', accent: '#A16207' },
    ],
    doors: [
      { id: 'sd_east', label: '西迴廊', targetRoomId: 'west_corridor', x: 94, y: 52, w: 6, h: 20, side: 'east' },
      { id: 'sd_north', label: '西側殿', targetRoomId: 'west_side_hall', x: 48, y: 6, w: 18, h: 6, side: 'north' },
      { id: 'sd_south', label: '御花園', targetRoomId: 'garden', x: 52, y: 94, w: 20, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'sn_e1', name: '磨墨太監', role: 'eunuch', x: 26, y: 44, patrolDy: 5, tint: '#DDD6FE' },
      { id: 'sn_m1', name: '稟奏閣臣', role: 'minister', x: 64, y: 55, patrolDx: 3, tint: '#FDE68A' },
    ],
  },
  {
    id: 'bedchamber',
    name: '乾清寢宮',
    shortName: '寢宮',
    icon: '🛏️',
    category: 'main',
    isNewExpansion: false,
    subtitle: '聖躬休養・今日結算・靜謐暖閣',
    purpose: '皇帝就寢休養與私人起居暖閣（支援 3D 實景試點）',
    mapWalkZoomDesktop: 0.98,
    mapWalkZoomMobile: 0.8,
    mapSpriteScale: 1.78,
    detailSpriteScale: 1.98,
    detailWidth: 780,
    detailHeight: 560,
    supports3D: true,
    floorColor: '#D6B692',
    floorPattern: 'wood',
    wallColor: '#692727',
    accent: '#BE185D',
    primaryAction: 'bedchamber',
    primaryActionLabel: '休養聖躬',
    spawnX: 34,
    spawnY: 64,
    props: [
      { id: 'b_carpet', label: '團花地毯', kind: 'carpet', x: 44, y: 54, w: 46, h: 42, solid: false, color: '#7E1D2D', accent: '#F5C45E' },
      { id: 'b_bed', label: '乾清龍榻', miniLabel: '龍床', kind: 'bed', x: 76, y: 36, w: 30, h: 32, solid: true, color: '#9D174D', accent: '#FDE047' },
      { id: 'b_screen', label: '山水屏風', miniLabel: '屏風', kind: 'screen', x: 36, y: 16, w: 34, h: 9, solid: true, color: '#6E4C2E', accent: '#BBF7D0' },
      { id: 'b_desk', label: '紫檀書桌', miniLabel: '書桌', kind: 'desk', x: 22, y: 40, w: 22, h: 14, solid: true, color: '#5A341C', accent: '#FDE68A' },
      { id: 'b_tea', label: '雕花茶桌', miniLabel: '茶桌', kind: 'tea_table', x: 52, y: 70, w: 18, h: 15, solid: true, color: '#6B3F22', accent: '#A7F3D0' },
      { id: 'b_wardrobe', label: '龍袍衣櫃', kind: 'wardrobe', x: 84, y: 78, w: 18, h: 12, solid: true, color: '#4E2A17', accent: '#EAB308' },
      { id: 'b_lan1', label: '宮燈', kind: 'lantern', x: 14, y: 20, w: 6, h: 6, solid: true, color: '#B45309', accent: '#FEF08A' },
    ],
    doors: [
      { id: 'bd_west', label: '東迴廊', targetRoomId: 'east_corridor', x: 6, y: 56, w: 6, h: 20, side: 'west' },
      { id: 'bd_north', label: '東偏殿', targetRoomId: 'east_side_hall', x: 50, y: 6, w: 18, h: 6, side: 'north' },
      { id: 'bd_south', label: '御花園', targetRoomId: 'garden', x: 48, y: 94, w: 18, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'bn_m1', name: '奉茶宮女', role: 'maid', x: 44, y: 56, patrolDx: 6, tint: '#FBCFE8' },
      { id: 'bn_g1', name: '守夜侍衛', role: 'guard', x: 14, y: 64, patrolDy: 6, tint: '#BAE6FD' },
    ],
  },
  {
    id: 'garden',
    name: '御花園',
    shortName: '花園',
    icon: '🌸',
    category: 'main',
    isNewExpansion: false,
    subtitle: '錦鯉池・飲茶亭・桃花石徑',
    purpose: '御苑散心、回復精神與非正式見官品茗之地',
    mapWalkZoomDesktop: 0.8,
    mapWalkZoomMobile: 0.62,
    mapSpriteScale: 1.42,
    detailSpriteScale: 1.56,
    detailWidth: 1020,
    detailHeight: 680,
    supports3D: false,
    floorColor: '#98B478',
    floorPattern: 'garden',
    wallColor: '#5B4E40',
    accent: '#15803D',
    primaryAction: 'garden',
    primaryActionLabel: '品茗見官',
    spawnX: 54,
    spawnY: 38,
    props: [
      { id: 'g_pond', label: '錦鯉池', miniLabel: '池塘', kind: 'koi_pond', x: 28, y: 56, w: 32, h: 36, solid: true, color: '#298399', accent: '#FB923C' },
      { id: 'g_bridge', label: '曲木拱橋', miniLabel: '橋', kind: 'bridge', x: 28, y: 56, w: 16, h: 12, solid: false, color: '#9A632F', accent: '#FDE68A' },
      { id: 'g_pav', label: '飲茶亭', miniLabel: '亭台', kind: 'pavilion', x: 76, y: 58, w: 24, h: 24, solid: false, color: '#3F6A57', accent: '#D4AF37' },
      { id: 'g_tea', label: '茶亭石桌', miniLabel: '茶桌', kind: 'tea_table', x: 76, y: 58, w: 12, h: 11, solid: true, color: '#CBD5E1', accent: '#86EFAC' },
      { id: 'g_rock', label: '太湖石假山', miniLabel: '假山', kind: 'rock', x: 56, y: 26, w: 12, h: 10, solid: true, color: '#64748B' },
      { id: 'g_t1', label: '桃花樹', kind: 'peach_tree', x: 86, y: 22, w: 13, h: 13, solid: true, color: '#F472B6', accent: '#15803D' },
      { id: 'g_t2', label: '桃花樹', kind: 'peach_tree', x: 14, y: 20, w: 13, h: 13, solid: true, color: '#F9A8D4', accent: '#15803D' },
      { id: 'g_t3', label: '桃花樹', kind: 'peach_tree', x: 88, y: 86, w: 12, h: 12, solid: true, color: '#F472B6', accent: '#15803D' },
    ],
    doors: [
      { id: 'gd_nw', label: '御書房', targetRoomId: 'study', x: 24, y: 6, w: 16, h: 6, side: 'north' },
      { id: 'gd_ne', label: '乾清寢宮', targetRoomId: 'bedchamber', x: 76, y: 6, w: 16, h: 6, side: 'north' },
      { id: 'gd_south', label: '南苑穿廊', targetRoomId: 'south_corridor', x: 50, y: 94, w: 24, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'gn_m1', name: '備茗宮女', role: 'maid', x: 66, y: 64, patrolDx: 6, tint: '#FBCFE8' },
      { id: 'gn_e1', name: '賞荷太監', role: 'eunuch', x: 46, y: 54, patrolDy: 8, tint: '#DDD6FE' },
    ],
  },
  {
    id: 'courtyard',
    name: '中央玉階庭院',
    shortName: '庭院',
    icon: '🏛️',
    category: 'court',
    isNewExpansion: false,
    subtitle: '連結四大正殿之中樞漢白玉廣場',
    purpose: '前朝儀式與通往東西迴廊、太和朝堂之中樞',
    mapWalkZoomDesktop: 0.76,
    mapWalkZoomMobile: 0.58,
    mapSpriteScale: 1.32,
    detailSpriteScale: 1.48,
    detailWidth: 960,
    detailHeight: 620,
    supports3D: false,
    floorColor: '#DCC7A2',
    floorPattern: 'marble',
    wallColor: '#7D2821',
    accent: '#B45309',
    primaryAction: 'throne',
    primaryActionLabel: '檢視朝政',
    spawnX: 50,
    spawnY: 54,
    props: [
      { id: 'c_path', label: '御階中道', kind: 'carpet', x: 50, y: 50, w: 20, h: 86, solid: false, color: '#EFE3C9', accent: '#C8A464' },
      { id: 'c_b1', label: '玉欄盆景', kind: 'bonsai', x: 24, y: 24, w: 9, h: 9, solid: true, color: '#15803D' },
      { id: 'c_b2', label: '玉欄盆景', kind: 'bonsai', x: 76, y: 24, w: 9, h: 9, solid: true, color: '#15803D' },
      { id: 'c_b3', label: '玉欄盆景', kind: 'bonsai', x: 24, y: 78, w: 9, h: 9, solid: true, color: '#15803D' },
      { id: 'c_b4', label: '玉欄盆景', kind: 'bonsai', x: 76, y: 78, w: 9, h: 9, solid: true, color: '#15803D' },
    ],
    doors: [
      { id: 'cd_n', label: '太和朝堂', targetRoomId: 'throne', x: 50, y: 6, w: 22, h: 6, side: 'north' },
      { id: 'cd_w', label: '西迴廊', targetRoomId: 'west_corridor', x: 6, y: 50, w: 6, h: 20, side: 'west' },
      { id: 'cd_e', label: '東迴廊', targetRoomId: 'east_corridor', x: 94, y: 50, w: 6, h: 20, side: 'east' },
      { id: 'cd_s', label: '御花園', targetRoomId: 'garden', x: 50, y: 94, w: 22, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'cn_e1', name: '傳報太監', role: 'eunuch', x: 38, y: 52, patrolDx: 18, tint: '#DDD6FE' },
      { id: 'cn_m1', name: '奉茶宮女', role: 'maid', x: 64, y: 40, patrolDy: 10, tint: '#FBCFE8' },
    ],
  },
  {
    id: 'west_corridor',
    name: '西迴廊',
    shortName: '西廊',
    icon: '🏮',
    category: 'corridor',
    isNewExpansion: false,
    subtitle: '紅柱雕樑・通往御書房與西側殿',
    purpose: '連結中央庭院、御書房與司禮值房之有頂迴廊',
    mapWalkZoomDesktop: 0.9,
    mapWalkZoomMobile: 0.72,
    mapSpriteScale: 1.6,
    detailSpriteScale: 1.75,
    detailWidth: 760,
    detailHeight: 460,
    supports3D: false,
    floorColor: '#CEB489',
    floorPattern: 'brick',
    wallColor: '#6F1D1B',
    accent: '#92400E',
    primaryAction: 'study',
    primaryActionLabel: '前往書房',
    spawnX: 50,
    spawnY: 54,
    props: [
      { id: 'wc_p1', label: '廊柱', kind: 'pillar', x: 25, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'wc_p2', label: '廊柱', kind: 'pillar', x: 50, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'wc_p3', label: '廊柱', kind: 'pillar', x: 75, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'wc_l1', label: '宮燈', kind: 'lantern', x: 38, y: 78, w: 6, h: 6, solid: true, color: '#B45309', accent: '#FEF08A' },
      { id: 'wc_l2', label: '宮燈', kind: 'lantern', x: 64, y: 78, w: 6, h: 6, solid: true, color: '#B45309', accent: '#FEF08A' },
    ],
    doors: [
      { id: 'wcd_w', label: '御書房', targetRoomId: 'study', x: 6, y: 52, w: 6, h: 24, side: 'west' },
      { id: 'wcd_e', label: '玉階庭院', targetRoomId: 'courtyard', x: 94, y: 52, w: 6, h: 24, side: 'east' },
      { id: 'wcd_n', label: '西側殿', targetRoomId: 'west_side_hall', x: 50, y: 6, w: 20, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'wcn_g1', name: '西廊巡衛', role: 'guard', x: 50, y: 48, patrolDx: 16, tint: '#BAE6FD' },
    ],
  },
  {
    id: 'east_corridor',
    name: '東迴廊',
    shortName: '東廊',
    icon: '🏮',
    category: 'corridor',
    isNewExpansion: false,
    subtitle: '紅柱雕樑・通往乾清寢宮與東偏殿',
    purpose: '連結中央庭院、乾清寢宮與東偏殿議政閣之有頂迴廊',
    mapWalkZoomDesktop: 0.9,
    mapWalkZoomMobile: 0.72,
    mapSpriteScale: 1.6,
    detailSpriteScale: 1.75,
    detailWidth: 760,
    detailHeight: 460,
    supports3D: false,
    floorColor: '#CEB489',
    floorPattern: 'brick',
    wallColor: '#6F1D1B',
    accent: '#92400E',
    primaryAction: 'bedchamber',
    primaryActionLabel: '返回寢宮',
    spawnX: 50,
    spawnY: 54,
    props: [
      { id: 'ec_p1', label: '廊柱', kind: 'pillar', x: 25, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'ec_p2', label: '廊柱', kind: 'pillar', x: 50, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'ec_p3', label: '廊柱', kind: 'pillar', x: 75, y: 22, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'ec_l1', label: '宮燈', kind: 'lantern', x: 38, y: 78, w: 6, h: 6, solid: true, color: '#B45309', accent: '#FEF08A' },
      { id: 'ec_l2', label: '宮燈', kind: 'lantern', x: 64, y: 78, w: 6, h: 6, solid: true, color: '#B45309', accent: '#FEF08A' },
    ],
    doors: [
      { id: 'ecd_w', label: '玉階庭院', targetRoomId: 'courtyard', x: 6, y: 52, w: 6, h: 24, side: 'west' },
      { id: 'ecd_e', label: '乾清寢宮', targetRoomId: 'bedchamber', x: 94, y: 52, w: 6, h: 24, side: 'east' },
      { id: 'ecd_n', label: '東偏殿', targetRoomId: 'east_side_hall', x: 50, y: 6, w: 20, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'ecn_g1', name: '東廊巡衛', role: 'guard', x: 50, y: 48, patrolDx: 16, tint: '#BAE6FD' },
    ],
  },
  // ============================================================
  // 8 NEWLY ADDED FUNCTIONAL IMPERIAL PALACE AREAS
  // ============================================================
  {
    id: 'palace_gate',
    name: '午門宮門',
    shortName: '宮門',
    icon: '🚪',
    category: 'court',
    isNewExpansion: true,
    subtitle: '正南重門・禁軍值守・出入皇城',
    purpose: '皇宮正南防禦要衝，檢閱宮門防務、出入首府皇城與兵械架',
    mapWalkZoomDesktop: 0.9,
    mapWalkZoomMobile: 0.72,
    mapSpriteScale: 1.6,
    detailSpriteScale: 1.72,
    detailWidth: 860,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#C5B69B',
    floorPattern: 'stone',
    wallColor: '#7F1D1D',
    accent: '#B91C1C',
    primaryAction: 'defense',
    primaryActionLabel: '宮門防禦',
    spawnX: 50,
    spawnY: 50,
    props: [
      { id: 'pg_door', label: '朱漆宮門', miniLabel: '宮門', kind: 'gate_door', x: 50, y: 90, w: 34, h: 8, solid: true, color: '#7F1D1D', accent: '#FACC15' },
      { id: 'pg_rack1', label: '禁軍兵器架', miniLabel: '兵架', kind: 'weapon_rack', x: 18, y: 40, w: 14, h: 20, solid: true, color: '#4B3621', accent: '#CBD5E1' },
      { id: 'pg_rack2', label: '禁軍兵器架', miniLabel: '兵架', kind: 'weapon_rack', x: 82, y: 40, w: 14, h: 20, solid: true, color: '#4B3621', accent: '#CBD5E1' },
      { id: 'pg_desk', label: '門禁登記案', miniLabel: '值桌', kind: 'desk', x: 24, y: 70, w: 18, h: 12, solid: true, color: '#5E341A', accent: '#FDE68A' },
      { id: 'pg_p1', label: '門樓紅柱', kind: 'pillar', x: 34, y: 26, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'pg_p2', label: '門樓紅柱', kind: 'pillar', x: 66, y: 26, w: 7, h: 7, solid: true, color: '#8C1D18' },
    ],
    doors: [
      { id: 'pgd_n', label: '南苑穿廊', targetRoomId: 'south_corridor', x: 50, y: 6, w: 26, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'pgn_g1', name: '午門校尉', role: 'guard', x: 40, y: 62, patrolDx: 8, tint: '#BAE6FD' },
      { id: 'pgn_g2', name: '禁軍值衛', role: 'guard', x: 66, y: 62, patrolDy: 6, tint: '#BAE6FD' },
    ],
  },
  {
    id: 'east_side_hall',
    name: '東偏殿・議政閣',
    shortName: '東偏殿',
    icon: '📋',
    category: 'wing',
    isNewExpansion: true,
    subtitle: '內閣商議・六部彙編・群臣候見',
    purpose: '宰輔與六部尚書合議軍國大事、擬定內閣總簡報之偏殿',
    mapWalkZoomDesktop: 0.94,
    mapWalkZoomMobile: 0.76,
    mapSpriteScale: 1.68,
    detailSpriteScale: 1.88,
    detailWidth: 800,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#D6BE96',
    floorPattern: 'wood',
    wallColor: '#692519',
    accent: '#B45309',
    primaryAction: 'study',
    primaryActionLabel: '內閣總簡報',
    spawnX: 50,
    spawnY: 74,
    props: [
      { id: 'esh_tbl', label: '議政長案', miniLabel: '長案', kind: 'table', x: 50, y: 46, w: 42, h: 18, solid: true, color: '#5A341C', accent: '#E5B94B' },
      { id: 'esh_ch1', label: '閣臣座椅', kind: 'chair', x: 34, y: 31, w: 9, h: 8, solid: false, color: '#78350F' },
      { id: 'esh_ch2', label: '閣臣座椅', kind: 'chair', x: 50, y: 31, w: 9, h: 8, solid: false, color: '#78350F' },
      { id: 'esh_ch3', label: '閣臣座椅', kind: 'chair', x: 66, y: 31, w: 9, h: 8, solid: false, color: '#78350F' },
      { id: 'esh_scr', label: '九州輿圖屏', miniLabel: '輿圖', kind: 'screen', x: 50, y: 12, w: 40, h: 8, solid: true, color: '#334155', accent: '#FDE68A' },
      { id: 'esh_shf', label: '政令檔櫃', miniLabel: '檔櫃', kind: 'bookshelf', x: 88, y: 50, w: 10, h: 30, solid: true, color: '#4A2B18' },
    ],
    doors: [
      { id: 'esh_w', label: '太和朝堂', targetRoomId: 'throne', x: 6, y: 50, w: 6, h: 18, side: 'west' },
      { id: 'esh_s', label: '東迴廊', targetRoomId: 'east_corridor', x: 42, y: 94, w: 18, h: 6, side: 'south' },
      { id: 'esh_n', label: '內廷庫房', targetRoomId: 'treasury_vault', x: 64, y: 6, w: 18, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'esh_n1', name: '內閣大學士', role: 'minister', x: 34, y: 62, patrolDx: 6, tint: '#FDE68A' },
      { id: 'esh_n2', name: '典籍書吏', role: 'clerk', x: 74, y: 64, patrolDy: 6, tint: '#E2E8F0' },
    ],
  },
  {
    id: 'west_side_hall',
    name: '西側殿・司禮值房',
    shortName: '西側殿',
    icon: '🖋️',
    category: 'wing',
    isNewExpansion: true,
    subtitle: '司禮監批紅・奏摺謄錄・傳旨印信',
    purpose: '彙整各地奏摺、掌管玉璽批紅與文書轉遞之側殿值房',
    mapWalkZoomDesktop: 0.94,
    mapWalkZoomMobile: 0.76,
    mapSpriteScale: 1.68,
    detailSpriteScale: 1.88,
    detailWidth: 800,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#D4BC96',
    floorPattern: 'wood',
    wallColor: '#5B251E',
    accent: '#7C2D12',
    primaryAction: 'throne',
    primaryActionLabel: '奏摺草擬',
    spawnX: 50,
    spawnY: 74,
    props: [
      { id: 'wsh_rk1', label: '奏摺架', miniLabel: '摺架', kind: 'scroll_rack', x: 24, y: 14, w: 30, h: 10, solid: true, color: '#4A2B18', accent: '#FEF3C7' },
      { id: 'wsh_rk2', label: '印信檔櫃', miniLabel: '印櫃', kind: 'bookshelf', x: 74, y: 14, w: 28, h: 10, solid: true, color: '#5A341E', accent: '#EAB308' },
      { id: 'wsh_d1', label: '批紅案', miniLabel: '批案', kind: 'desk', x: 30, y: 46, w: 24, h: 14, solid: true, color: '#64381E', accent: '#FCA5A5' },
      { id: 'wsh_d2', label: '謄錄書案', miniLabel: '書案', kind: 'desk', x: 72, y: 46, w: 24, h: 14, solid: true, color: '#64381E', accent: '#FDE68A' },
      { id: 'wsh_tea', label: '候旨茶桌', miniLabel: '茶桌', kind: 'tea_table', x: 50, y: 74, w: 14, h: 12, solid: true, color: '#6B4226', accent: '#86EFAC' },
    ],
    doors: [
      { id: 'wsh_e', label: '太和朝堂', targetRoomId: 'throne', x: 94, y: 50, w: 6, h: 18, side: 'east' },
      { id: 'wsh_s', label: '西迴廊', targetRoomId: 'west_corridor', x: 48, y: 94, w: 18, h: 6, side: 'south' },
      { id: 'wsh_n', label: '內廷後庭', targetRoomId: 'inner_courtyard', x: 34, y: 6, w: 18, h: 6, side: 'north' },
    ],
    npcs: [
      { id: 'wsh_n1', name: '掌印太監', role: 'eunuch', x: 30, y: 62, patrolDx: 5, tint: '#DDD6FE' },
      { id: 'wsh_n2', name: '文書中書', role: 'clerk', x: 72, y: 62, patrolDy: 5, tint: '#E2E8F0' },
    ],
  },
  {
    id: 'inner_courtyard',
    name: '內廷後庭院',
    shortName: '後庭院',
    icon: '🪴',
    category: 'court',
    isNewExpansion: true,
    subtitle: '北翼古井・靜謐青石・連通膳房庫房',
    purpose: '後廷生活區中樞，連結御膳房、內廷庫房與太監宮女住處',
    mapWalkZoomDesktop: 0.84,
    mapWalkZoomMobile: 0.66,
    mapSpriteScale: 1.48,
    detailSpriteScale: 1.65,
    detailWidth: 920,
    detailHeight: 580,
    supports3D: false,
    floorColor: '#C2BA9F',
    floorPattern: 'stone',
    wallColor: '#5B4736',
    accent: '#0F766E',
    primaryAction: 'inner_court',
    primaryActionLabel: '內務府帳簿',
    spawnX: 50,
    spawnY: 56,
    props: [
      { id: 'ic_well', label: '青石古井', miniLabel: '古井', kind: 'well', x: 50, y: 42, w: 14, h: 14, solid: true, color: '#2E7D8C', accent: '#94A3B8' },
      { id: 'ic_b1', label: '翠竹盆景', kind: 'bonsai', x: 22, y: 26, w: 10, h: 10, solid: true, color: '#15803D' },
      { id: 'ic_b2', label: '翠竹盆景', kind: 'bonsai', x: 78, y: 26, w: 10, h: 10, solid: true, color: '#15803D' },
      { id: 'ic_tbl', label: '石桌石凳', miniLabel: '石桌', kind: 'tea_table', x: 28, y: 70, w: 14, h: 12, solid: true, color: '#94A3B8' },
      { id: 'ic_tree', label: '庭院桂樹', kind: 'peach_tree', x: 78, y: 72, w: 14, h: 14, solid: true, color: '#4D7C0F', accent: '#FDE047' },
    ],
    doors: [
      { id: 'icd_w', label: '御膳房', targetRoomId: 'imperial_kitchen', x: 6, y: 48, w: 6, h: 20, side: 'west' },
      { id: 'icd_e', label: '內廷庫房', targetRoomId: 'treasury_vault', x: 94, y: 48, w: 6, h: 20, side: 'east' },
      { id: 'icd_n', label: '敬事廂房', targetRoomId: 'servants_quarters', x: 50, y: 6, w: 20, h: 6, side: 'north' },
      { id: 'icd_s', label: '西側殿', targetRoomId: 'west_side_hall', x: 34, y: 94, w: 18, h: 6, side: 'south' },
      { id: 'icd_s2', label: '太和朝堂', targetRoomId: 'throne', x: 66, y: 94, w: 18, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'icn_m1', name: '提水宮女', role: 'maid', x: 40, y: 50, patrolDx: 8, tint: '#FBCFE8' },
      { id: 'icn_e1', name: '灑掃太監', role: 'eunuch', x: 62, y: 60, patrolDy: 6, tint: '#DDD6FE' },
    ],
  },
  {
    id: 'imperial_kitchen',
    name: '御膳房',
    shortName: '御膳房',
    icon: '🍲',
    category: 'service',
    isNewExpansion: true,
    subtitle: '禦廚大灶・藥膳御點・糧食調理',
    purpose: '烹製皇帝與宮人膳食，可查看糧耗並實際「開爐備膳」回復體力',
    mapWalkZoomDesktop: 0.98,
    mapWalkZoomMobile: 0.8,
    mapSpriteScale: 1.78,
    detailSpriteScale: 2.0,
    detailWidth: 760,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#BFA788',
    floorPattern: 'brick',
    wallColor: '#5B2D1B',
    accent: '#EA580C',
    primaryAction: 'kitchen_rest',
    primaryActionLabel: '開爐備膳（回體力）',
    spawnX: 54,
    spawnY: 66,
    props: [
      { id: 'ik_st1', label: '琉璃大灶', miniLabel: '灶台', kind: 'stove', x: 22, y: 20, w: 24, h: 16, solid: true, color: '#7C2D12', accent: '#FB923C' },
      { id: 'ik_st2', label: '煲湯爐灶', miniLabel: '湯灶', kind: 'stove', x: 58, y: 20, w: 22, h: 16, solid: true, color: '#7C2D12', accent: '#FDBA74' },
      { id: 'ik_chop', label: '切配長案', miniLabel: '案板', kind: 'chopping_table', x: 32, y: 56, w: 30, h: 15, solid: true, color: '#9A632F', accent: '#FEF3C7' },
      { id: 'ik_pot', label: '銅鍋調料架', miniLabel: '料架', kind: 'pot_rack', x: 84, y: 40, w: 12, h: 30, solid: true, color: '#5A341C', accent: '#EAB308' },
      { id: 'ik_sack', label: '精米糧囤', miniLabel: '糧囤', kind: 'grain_sack', x: 16, y: 78, w: 18, h: 16, solid: true, color: '#D6B87A', accent: '#78350F' },
    ],
    doors: [
      { id: 'ikd_e', label: '內廷後庭', targetRoomId: 'inner_courtyard', x: 94, y: 56, w: 6, h: 20, side: 'east' },
    ],
    npcs: [
      { id: 'ikn_c1', name: '御廚總管', role: 'chef', x: 34, y: 38, patrolDx: 8, tint: '#FED7AA' },
      { id: 'ikn_c2', name: '幫廚小太監', role: 'eunuch', x: 64, y: 42, patrolDy: 6, tint: '#DDD6FE' },
    ],
  },
  {
    id: 'treasury_vault',
    name: '內廷庫房',
    shortName: '庫房',
    icon: '🪙',
    category: 'service',
    isNewExpansion: true,
    subtitle: '內帑金庫・糧囤重地・雙帳核對',
    purpose: '存放皇室私庫（內帑）金銀與糧帛，並供檢視國庫與內帑分帳調撥',
    mapWalkZoomDesktop: 0.98,
    mapWalkZoomMobile: 0.8,
    mapSpriteScale: 1.78,
    detailSpriteScale: 2.0,
    detailWidth: 760,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#AE9D86',
    floorPattern: 'stone',
    wallColor: '#4A3728',
    accent: '#CA8A04',
    primaryAction: 'inner_court',
    primaryActionLabel: '核對雙帳／調撥',
    spawnX: 46,
    spawnY: 68,
    props: [
      { id: 'tv_g1', label: '內帑金箱', miniLabel: '金箱', kind: 'gold_chest', x: 22, y: 24, w: 20, h: 15, solid: true, color: '#92400E', accent: '#FACC15' },
      { id: 'tv_g2', label: '御寶銀箱', miniLabel: '銀箱', kind: 'gold_chest', x: 50, y: 24, w: 20, h: 15, solid: true, color: '#78350F', accent: '#E2E8F0' },
      { id: 'tv_gr1', label: '內庫糧囤', miniLabel: '糧囤', kind: 'grain_sack', x: 80, y: 26, w: 20, h: 18, solid: true, color: '#C29B59', accent: '#78350F' },
      { id: 'tv_gr2', label: '絹帛貨櫃', miniLabel: '貨櫃', kind: 'bookshelf', x: 82, y: 66, w: 16, h: 24, solid: true, color: '#5A341C', accent: '#FDE68A' },
      { id: 'tv_dk', label: '內務帳桌', miniLabel: '帳桌', kind: 'ledger_desk', x: 28, y: 62, w: 24, h: 14, solid: true, color: '#4E2A17', accent: '#93C5FD' },
    ],
    doors: [
      { id: 'tvd_w', label: '內廷後庭', targetRoomId: 'inner_courtyard', x: 6, y: 50, w: 6, h: 20, side: 'west' },
      { id: 'tvd_s', label: '東偏殿', targetRoomId: 'east_side_hall', x: 48, y: 94, w: 18, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'tvn_g1', name: '庫門侍衛', role: 'guard', x: 16, y: 46, patrolDy: 6, tint: '#BAE6FD' },
      { id: 'tvn_c1', name: '內務管帳', role: 'clerk', x: 46, y: 48, patrolDx: 6, tint: '#FDE68A' },
    ],
  },
  {
    id: 'servants_quarters',
    name: '敬事廂房',
    shortName: '宮人廂房',
    icon: '🛌',
    category: 'service',
    isNewExpansion: true,
    subtitle: '太監宮女住處・內廷起居・士氣考績',
    purpose: '宮女與太監歇宿起居之地，檢視並增減內廷差役、維持宮廷士氣',
    mapWalkZoomDesktop: 0.98,
    mapWalkZoomMobile: 0.8,
    mapSpriteScale: 1.78,
    detailSpriteScale: 2.0,
    detailWidth: 780,
    detailHeight: 540,
    supports3D: false,
    floorColor: '#CBB18D',
    floorPattern: 'wood',
    wallColor: '#593A2B',
    accent: '#9333EA',
    primaryAction: 'inner_court',
    primaryActionLabel: '管理宮人／士氣',
    spawnX: 50,
    spawnY: 66,
    props: [
      { id: 'sq_b1', label: '宮女床榻', miniLabel: '床', kind: 'bunk_bed', x: 20, y: 26, w: 22, h: 18, solid: true, color: '#9D174D', accent: '#FBCFE8' },
      { id: 'sq_b2', label: '宮女床榻', miniLabel: '床', kind: 'bunk_bed', x: 20, y: 58, w: 22, h: 18, solid: true, color: '#9D174D', accent: '#FBCFE8' },
      { id: 'sq_b3', label: '太監床榻', miniLabel: '床', kind: 'bunk_bed', x: 80, y: 26, w: 22, h: 18, solid: true, color: '#4C1D95', accent: '#DDD6FE' },
      { id: 'sq_b4', label: '太監床榻', miniLabel: '床', kind: 'bunk_bed', x: 80, y: 58, w: 22, h: 18, solid: true, color: '#4C1D95', accent: '#DDD6FE' },
      { id: 'sq_w1', label: '衣箱木櫃', miniLabel: '衣櫃', kind: 'wardrobe', x: 50, y: 14, w: 22, h: 10, solid: true, color: '#5A341C' },
      { id: 'sq_wb', label: '銅盆架', kind: 'washbasin', x: 50, y: 42, w: 10, h: 10, solid: true, color: '#64748B', accent: '#7DD3FC' },
    ],
    doors: [
      { id: 'sqd_s', label: '內廷後庭', targetRoomId: 'inner_courtyard', x: 50, y: 94, w: 22, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'sqn_m1', name: '値班宮女', role: 'maid', x: 36, y: 44, patrolDy: 10, tint: '#FBCFE8' },
      { id: 'sqn_e1', name: '管事太監', role: 'eunuch', x: 64, y: 44, patrolDy: 10, tint: '#DDD6FE' },
    ],
  },
  {
    id: 'south_corridor',
    name: '南苑穿廊',
    shortName: '南穿廊',
    icon: '⛩️',
    category: 'corridor',
    isNewExpansion: true,
    subtitle: '貫通御花園與午門宮門之長廊',
    purpose: '前門守衛與御苑之間嘅緩衝長廊，戰時為午門失守後第二防線',
    mapWalkZoomDesktop: 0.9,
    mapWalkZoomMobile: 0.72,
    mapSpriteScale: 1.6,
    detailSpriteScale: 1.75,
    detailWidth: 820,
    detailHeight: 460,
    supports3D: false,
    floorColor: '#CBB896',
    floorPattern: 'brick',
    wallColor: '#6E2B20',
    accent: '#9A3412',
    primaryAction: 'defense',
    primaryActionLabel: '檢視防線',
    spawnX: 50,
    spawnY: 54,
    props: [
      { id: 'sc_p1', label: '紅柱', kind: 'pillar', x: 24, y: 26, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'sc_p2', label: '紅柱', kind: 'pillar', x: 76, y: 26, w: 7, h: 7, solid: true, color: '#8C1D18' },
      { id: 'sc_b1', label: '石盆景', kind: 'bonsai', x: 24, y: 74, w: 9, h: 9, solid: true, color: '#15803D' },
      { id: 'sc_b2', label: '石盆景', kind: 'bonsai', x: 76, y: 74, w: 9, h: 9, solid: true, color: '#15803D' },
    ],
    doors: [
      { id: 'scd_n', label: '御花園', targetRoomId: 'garden', x: 50, y: 6, w: 24, h: 6, side: 'north' },
      { id: 'scd_s', label: '午門宮門', targetRoomId: 'palace_gate', x: 50, y: 94, w: 24, h: 6, side: 'south' },
    ],
    npcs: [
      { id: 'scn_g1', name: '穿廊侍衛', role: 'guard', x: 50, y: 50, patrolDx: 18, tint: '#BAE6FD' },
    ],
  },
];

export const PALACE_ROOM_SPEC_MAP: Record<PalaceRoomId, PalaceRoomSpec> = Object.fromEntries(
  PALACE_ROOM_SPECS.map((s) => [s.id, s])
) as Record<PalaceRoomId, PalaceRoomSpec>;

export const PALACE_3D_PILOT_IDS: ReadonlyArray<PalaceRoomId> = ['throne', 'bedchamber'];

export function getPalaceRoomZoom(roomId: PalaceRoomId, isMobile: boolean): number {
  const spec = PALACE_ROOM_SPEC_MAP[roomId];
  return isMobile ? spec.mapWalkZoomMobile : spec.mapWalkZoomDesktop;
}

export function getPalaceRoomBlocker(
  roomId: PalaceRoomId,
  nx: number, // 0..100
  ny: number, // 0..100
  pad = 2.6
): string | null {
  if (nx < 8 || nx > 92 || ny < 10 || ny > 92) return '宮殿高牆';
  const spec = PALACE_ROOM_SPEC_MAP[roomId];
  for (const p of spec.props) {
    if (!p.solid) continue;
    // Allow walking across wooden bridge inside koi pond
    if (p.kind === 'koi_pond') {
      const bridge = spec.props.find((b) => b.kind === 'bridge');
      if (
        bridge &&
        nx >= bridge.x - bridge.w / 2 - 1 &&
        nx <= bridge.x + bridge.w / 2 + 1 &&
        ny >= bridge.y - bridge.h / 2 - 1 &&
        ny <= bridge.y + bridge.h / 2 + 1
      ) {
        continue;
      }
    }
    const hw = p.w / 2 + pad;
    const hh = p.h / 2 + pad;
    if (nx >= p.x - hw && nx <= p.x + hw && ny >= p.y - hh && ny <= p.y + hh) {
      return p.label;
    }
  }
  return null;
}

export function clampPalaceRoomPoint(
  roomId: PalaceRoomId,
  nextX: number,
  nextY: number,
  prevX: number,
  prevY: number,
  pad = 2.6
): { x: number; y: number; blockedBy?: string } {
  const cx = Math.max(8, Math.min(92, nextX));
  const cy = Math.max(10, Math.min(92, nextY));
  const block = getPalaceRoomBlocker(roomId, cx, cy, pad);
  if (!block) return { x: cx, y: cy };
  if (getPalaceRoomBlocker(roomId, cx, prevY, pad) === null) {
    return { x: cx, y: prevY, blockedBy: block };
  }
  if (getPalaceRoomBlocker(roomId, prevX, cy, pad) === null) {
    return { x: prevX, y: cy, blockedBy: block };
  }
  return { x: prevX, y: prevY, blockedBy: block };
}

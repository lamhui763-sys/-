import type {
  CivilizationTreasury,
  EraId,
  Inventory,
  IslandState,
  MinistryId,
  TalentCandidate,
  TalentDepartmentId,
  TalentMarketState,
  TalentRarity,
} from './types';
import { TALENT_RANK_META } from './feudal';

export interface TalentDepartmentMeta {
  id: TalentDepartmentId;
  name: string;
  shortName: string;
  icon: string;
  color: string;
  category: 'chancellor' | 'ministry' | 'bureau';
  roleBadge: string;
  parentMinistry?: MinistryId;
  parentLabel?: string;
  primaryEffectLabel: string;
  autoEffectLabel: string;
  relatedPanel: string;
}

export const MINISTRY_ORDER: MinistryId[] = [
  'personnel',
  'revenue',
  'rites',
  'war',
  'justice',
  'works',
];

export const TALENT_DEPARTMENT_ORDER: TalentDepartmentId[] = [
  'chancellor',
  'personnel',
  'revenue',
  'rites',
  'war',
  'justice',
  'works',
  'agriculture',
  'mining',
  'building',
  'cooking',
  'military',
  'trade',
  'fishery',
  'science',
  'naval',
];

export const TALENT_DEPARTMENTS: Record<TalentDepartmentId, TalentDepartmentMeta> = {
  chancellor: {
    id: 'chancellor',
    name: '宰相 / 首輔',
    shortName: '宰相',
    icon: '👑',
    color: '#FDE047',
    category: 'chancellor',
    roleBadge: '宰相大才',
    primaryEffectLabel: '統籌三省六部、全面提升六部實質效能',
    autoEffectLabel: '每日統籌尚書省執行，定期匯報六部工作與短板',
    relatedPanel: '朝廷 / 三省六部總覽',
  },
  personnel: {
    id: 'personnel',
    name: '吏部（人事）',
    shortName: '吏部',
    icon: '📜',
    color: '#93C5FD',
    category: 'ministry',
    roleBadge: '吏部文官',
    primaryEffectLabel: '官員忠誠每日回復、考績精準度與升遷折減',
    autoEffectLabel: '自動考績核定、穩定官員忠誠並整理繼任檔案',
    relatedPanel: '朝廷 / 吏部面板',
  },
  revenue: {
    id: 'revenue',
    name: '戶部（財政）',
    shortName: '戶部',
    icon: '💰',
    color: '#FCD34D',
    category: 'ministry',
    roleBadge: '戶部算師',
    primaryEffectLabel: '每日稅收效率提升、國庫統籌與準時發薪',
    autoEffectLabel: '每日結算額外徵稅加成並防止稅款流失（統轄司農司）',
    relatedPanel: '朝廷 / 戶部（含司農司）',
  },
  rites: {
    id: 'rites',
    name: '禮部（禮儀教化）',
    shortName: '禮部',
    icon: '🏮',
    color: '#F9A8D4',
    category: 'ministry',
    roleBadge: '禮部學士',
    primaryEffectLabel: '百姓心情回復、文化教育水平與節慶婚嫁加成',
    autoEffectLabel: '定期教化百姓、提升民心與文化分數',
    relatedPanel: '朝廷 / 禮部面板',
  },
  war: {
    id: 'war',
    name: '兵部（軍事）',
    shortName: '兵部',
    icon: '⚔️',
    color: '#FCA5A5',
    category: 'ministry',
    roleBadge: '兵部武將',
    primaryEffectLabel: '全島總防禦、守備軍戰力與出征勝率提升',
    autoEffectLabel: '持續操練守備軍並強化海防城牆禦敵效能',
    relatedPanel: '朝廷 / 兵部面板',
  },
  justice: {
    id: 'justice',
    name: '刑部（司法）',
    shortName: '刑部',
    icon: '⚖️',
    color: '#C4B5FD',
    category: 'ministry',
    roleBadge: '刑部法官',
    primaryEffectLabel: '犯罪率壓制、公共治安提升與監獄審訊效率',
    autoEffectLabel: '每日稽查不法、降低犯罪率並防範欠薪貪污',
    relatedPanel: '朝廷 / 刑部面板',
  },
  works: {
    id: 'works',
    name: '工部（工程）',
    shortName: '工部',
    icon: '🏛️',
    color: '#FDBA74',
    category: 'ministry',
    roleBadge: '工部匠師',
    primaryEffectLabel: '房屋道路造船建材折減與農田水利修築增效',
    autoEffectLabel: '減免工程耗材並維護領地城牆、道路與水利',
    relatedPanel: '朝廷 / 工部面板',
  },
  agriculture: {
    id: 'agriculture',
    name: '農業司（司農）',
    shortName: '農業',
    icon: '🌾',
    color: '#86EFAC',
    category: 'bureau',
    roleBadge: '戶部·司農專才',
    parentMinistry: 'revenue',
    parentLabel: '歸屬戶部 · 司農司',
    primaryEffectLabel: '糧食產量與奴隸農作產出提升',
    autoEffectLabel: '每 10 秒自動收成糧食入國庫',
    relatedPanel: '戶部 · 司農司 / 奴隸所',
  },
  mining: {
    id: 'mining',
    name: '採礦局',
    shortName: '採礦',
    icon: '⛏️',
    color: '#FCD34D',
    category: 'bureau',
    roleBadge: '工部·礦冶專才',
    parentMinistry: 'works',
    parentLabel: '歸屬工部 · 礦冶局',
    primaryEffectLabel: '原木、石塊與鐵礦產量提升',
    autoEffectLabel: '每 10 秒自動採礦（石 / 鐵，偶得金礦）',
    relatedPanel: '工部 / 奴隸所',
  },
  building: {
    id: 'building',
    name: '營造局',
    shortName: '建造',
    icon: '🏗️',
    color: '#FDBA74',
    category: 'bureau',
    roleBadge: '工部·營造專才',
    parentMinistry: 'works',
    parentLabel: '歸屬工部 · 營造局',
    primaryEffectLabel: '修繕效率與營火維護提升',
    autoEffectLabel: '每 10 秒自動修補木屋並添柴續火',
    relatedPanel: '工部 / 營地建築',
  },
  cooking: {
    id: 'cooking',
    name: '光祿寺（烹飪）',
    shortName: '烹飪',
    icon: '🍲',
    color: '#F9A8D4',
    category: 'bureau',
    roleBadge: '禮部·膳房專才',
    parentMinistry: 'rites',
    parentLabel: '歸屬禮部 · 祭祀膳房',
    primaryEffectLabel: '料理產出與補給效率提升',
    autoEffectLabel: '每 30 秒自動以生食烹煮料理給在線玩家',
    relatedPanel: '禮部 / 飲食補給',
  },
  military: {
    id: 'military',
    name: '衛戍營',
    shortName: '軍事',
    icon: '🛡️',
    color: '#FCA5A5',
    category: 'bureau',
    roleBadge: '兵部·邊防專才',
    parentMinistry: 'war',
    parentLabel: '歸屬兵部 · 衛戍營',
    primaryEffectLabel: '島嶼總防禦力提升',
    autoEffectLabel: '全時自動警戒並強化島嶼城防',
    relatedPanel: '兵部 / 文明航海',
  },
  trade: {
    id: 'trade',
    name: '市舶貿易局',
    shortName: '貿易',
    icon: '⚖️',
    color: '#FDE047',
    category: 'bureau',
    roleBadge: '戶部·商貿專才',
    parentMinistry: 'revenue',
    parentLabel: '歸屬戶部 · 市舶局',
    primaryEffectLabel: '殖民地貢品與市場貿易收益提升',
    autoEffectLabel: '每 30 秒將過剩木石自動交易換取金礦與糧食',
    relatedPanel: '戶部 / 市場交易',
  },
  fishery: {
    id: 'fishery',
    name: '漁政水利局',
    shortName: '漁業',
    icon: '🐟',
    color: '#7DD3FC',
    category: 'bureau',
    roleBadge: '工部·河海專才',
    parentMinistry: 'works',
    parentLabel: '歸屬工部 · 水利漁政',
    primaryEffectLabel: '漁網與淡水採集效率提升',
    autoEffectLabel: '每 10 秒自動捕魚取水入國庫',
    relatedPanel: '工部 / 奴隸所',
  },
  science: {
    id: 'science',
    name: '格物司',
    shortName: '科學',
    icon: '🔬',
    color: '#C4B5FD',
    category: 'bureau',
    roleBadge: '工部·格物司專才',
    parentMinistry: 'works',
    parentLabel: '歸屬工部 · 格物司',
    primaryEffectLabel: '文明時代研究點與知識點提升',
    autoEffectLabel: '每 10 秒自動累積文明進度與知識點',
    relatedPanel: '工部 / 文明研發',
  },
  naval: {
    id: 'naval',
    name: '水師造船司',
    shortName: '航海',
    icon: '⛵',
    color: '#38BDF8',
    category: 'bureau',
    roleBadge: '兵部·水師專才',
    parentMinistry: 'war',
    parentLabel: '歸屬兵部 · 水師司',
    primaryEffectLabel: '個人與遠征艦隊戰力提升',
    autoEffectLabel: '自動校準航線，全面強化艦隊遠征戰力',
    relatedPanel: '兵部 / 文明航海',
  },
};

export const TALENT_REFRESH_COST_GOLD = 1;
export const TALENT_REFRESH_COST_FOOD = 60;

export const TALENT_RARITY_META: Record<TalentRarity, { label: string; badgeClass: string; starsRange: string }> = {
  common: {
    label: '普通',
    badgeClass: 'bg-[#292524] border-[#A8A29E]/50 text-[#E7E5E4]',
    starsRange: '1-2★',
  },
  rare: {
    label: '稀有',
    badgeClass: 'bg-[#172554] border-[#60A5FA]/60 text-[#BFDBFE]',
    starsRange: '3★',
  },
  epic: {
    label: '史詩',
    badgeClass: 'bg-[#3B0764]/85 border-[#F59E0B]/75 text-[#FDE047]',
    starsRange: '4-5★',
  },
};

const NAME_POOL: Record<TalentDepartmentId, Array<{ name: string; title: string; avatar: string }>> = {
  chancellor: [
    { name: '張居正', title: '內閣首輔', avatar: '👑' },
    { name: '諸葛明', title: '輔政丞相', avatar: '🪶' },
    { name: '范文正', title: '參知政事', avatar: '📜' },
  ],
  personnel: [
    { name: '謝安石', title: '吏部銓選郎', avatar: '📜' },
    { name: '狄仁傑', title: '考功清吏', avatar: '🪪' },
    { name: '韓琦', title: '天官太宰', avatar: '🎩' },
  ],
  revenue: [
    { name: '劉晏', title: '度支算師', avatar: '🧮' },
    { name: '桑弘羊', title: '司農財政使', avatar: '💰' },
    { name: '沈清算', title: '戶部左侍郎', avatar: '🪙' },
  ],
  rites: [
    { name: '歐陽修', title: '禮部太常卿', avatar: '🏮' },
    { name: '柳宗元', title: '崇文大學士', avatar: '📖' },
    { name: '蔡文姬', title: '禮樂祭酒', avatar: '🎶' },
  ],
  war: [
    { name: '戚繼光', title: '兵部鎮海將軍', avatar: '⚔️' },
    { name: '李靖', title: '六師統帥', avatar: '🪖' },
    { name: '穆桂英', title: '護國都督', avatar: '🛡️' },
  ],
  justice: [
    { name: '包拯', title: '刑部龍圖判官', avatar: '⚖️' },
    { name: '宋慈', title: '提點刑獄官', avatar: '🔍' },
    { name: '海瑞', title: '鐵面大理卿', avatar: '🔨' },
  ],
  works: [
    { name: '李冰', title: '工部水工宗師', avatar: '🌊' },
    { name: '魯班師', title: '將作大匠', avatar: '🏛️' },
    { name: '宇文愷', title: '營繕總監', avatar: '📐' },
  ],
  agriculture: [
    { name: '林伯', title: '老練農監', avatar: '🧑‍🌾' },
    { name: '青禾', title: '梯田技師', avatar: '👩‍🌾' },
    { name: '沈豐', title: '豐收總管', avatar: '🌾' },
  ],
  mining: [
    { name: '趙鐵柱', title: '礦脈工頭', avatar: '👷' },
    { name: '石堅', title: '深井採礦師', avatar: '⛏️' },
    { name: '陸鋼', title: '冶煉總匠', avatar: '🪨' },
  ],
  building: [
    { name: '魯安', title: '巧手木匠', avatar: '🪚' },
    { name: '周樑', title: '營地營造官', avatar: '👷‍♀️' },
    { name: '陳矩', title: '石堡建築師', avatar: '🏰' },
  ],
  cooking: [
    { name: '阿香', title: '島嶼掌勺', avatar: '👩‍🍳' },
    { name: '許味', title: '宮廷御廚', avatar: '👨‍🍳' },
    { name: '蘇暖', title: '膳食總管', avatar: '🍲' },
  ],
  military: [
    { name: '岳勇', title: '守備隊長', avatar: '🪖' },
    { name: '白嵐', title: '鎮島都督', avatar: '⚔️' },
    { name: '霍盾', title: '城防統帥', avatar: '🛡️' },
  ],
  trade: [
    { name: '錢順', title: '市集掌櫃', avatar: '🧑‍💼' },
    { name: '葉盈', title: '商會總管', avatar: '👩‍💼' },
    { name: '陶衡', title: '島嶼度支使', avatar: '📜' },
  ],
  fishery: [
    { name: '阿海', title: '漁港老手', avatar: '🎣' },
    { name: '潮音', title: '潮汐網師', avatar: '🐟' },
    { name: '江濤', title: '漁政主管', avatar: '⚓' },
  ],
  science: [
    { name: '墨衡', title: '工學書記', avatar: '🧑‍🔬' },
    { name: '顧明', title: '博物學者', avatar: '👩‍🔬' },
    { name: '方格', title: '格物院長', avatar: '🔭' },
  ],
  naval: [
    { name: '鄭遠', title: '引水領航', avatar: '🧭' },
    { name: '海燕', title: '遠洋船長', avatar: '⛵' },
    { name: '魏瀾', title: '艦隊提督', avatar: '🏴‍☠️' },
  ],
};

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getEraTalentMultiplier(era: EraId): number {
  switch (era) {
    case 'primitive':
      return 0;
    case 'neolithic':
      return 1;
    case 'feudal':
      return 2;
    case 'industrial':
      return 3;
    case 'modern':
      return 4;
    default:
      return 1;
  }
}

function buildTalentCandidate(
  dept: TalentDepartmentId,
  day: number,
  refreshCount: number,
  slotIndex: number,
  eraTier: number,
  rng: () => number,
  forceMinStars?: 3 | 4
): TalentCandidate {
  const pool = NAME_POOL[dept];
  const pick = pool[Math.floor(rng() * pool.length)];

  const roll = rng();
  let rarity: TalentRarity = 'common';
  let stars: 1 | 2 | 3 | 4 | 5 = 1;
  if (roll > 0.84 - eraTier * 0.04) {
    rarity = 'epic';
    stars = rng() > 0.45 ? 5 : 4;
  } else if (roll > 0.42 - eraTier * 0.05) {
    rarity = 'rare';
    stars = 3;
  } else {
    rarity = 'common';
    stars = rng() > 0.5 ? 2 : 1;
  }

  if (forceMinStars === 4 && stars < 4) {
    stars = 4;
    rarity = 'epic';
  } else if (forceMinStars === 3 && stars < 3) {
    stars = 3;
    rarity = 'rare';
  }

  const baseStat = stars === 5 ? 88 : stars === 4 ? 76 : stars === 3 ? 64 : stars === 2 ? 48 : 36;
  const stats = {} as Record<string, number>;
  for (const d of TALENT_DEPARTMENT_ORDER) {
    if (d === dept) {
      stats[d] = Math.min(99, baseStat + Math.floor(rng() * 11));
    } else {
      stats[d] = Math.max(12, Math.floor(baseStat * (0.28 + rng() * 0.3)));
    }
  }

  // Chancellor has higher base coordination scaling, ministries & bureaus standard scaling
  const bonusPct =
    dept === 'chancellor'
      ? stars === 5
        ? 30
        : stars === 4
          ? 24
          : stars === 3
            ? 18
            : 14
      : stars === 5
        ? 55
        : stars === 4
          ? 42
          : stars === 3
            ? 30
            : stars === 2
              ? 20
              : 12;

  const hireCostGold =
    dept === 'chancellor'
      ? stars >= 4
        ? 8
        : 5
      : stars === 5
        ? 10
        : stars === 4
          ? 6
          : stars === 3
            ? 3
            : stars === 2
              ? 2
              : 1;
  const hireCostFood = stars === 5 ? 360 : stars === 4 ? 220 : stars === 3 ? 130 : stars === 2 ? 80 : 45;
  const hireCostWood = stars === 5 ? 240 : stars === 4 ? 150 : stars === 3 ? 90 : stars === 2 ? 50 : 30;

  const dailySalaryGold =
    dept === 'chancellor' ? 2 : stars >= 4 ? 2 : stars === 3 ? 1 : 0;
  const dailySalaryFood = stars === 5 ? 60 : stars === 4 ? 40 : stars === 3 ? 25 : stars === 2 ? 15 : 8;

  const meta = TALENT_DEPARTMENTS[dept];
  return {
    id: `tal-d${day}-r${refreshCount}-${slotIndex}-${dept}`,
    name: pick.name,
    avatar: pick.avatar,
    title: pick.title,
    department: dept,
    rarity,
    stars,
    stats,
    bonusPct,
    autoSkillLabel: meta.autoEffectLabel,
    hireCostGold,
    hireCostFood,
    hireCostWood,
    dailySalaryGold,
    dailySalaryFood,
    assignedDepartment: null,
    unpaidDays: 0,
    age: 24 + Math.floor(rng() * 30),
    health: 84 + Math.floor(rng() * 16),
    sick: false,
    loyalty: 74 + Math.floor(rng() * 16),
    rank: dept === 'chancellor' || stars >= 4 ? 'deputy' : stars >= 2 ? 'clerk' : 'intern',
    reviewScore: Math.min(95, (stats[dept] ?? 65) - 4),
    lastReviewDay: day,
    successorId: null,
  };
}

export function generateTalentCandidates(
  day: number,
  refreshCount: number,
  era: EraId,
  count = 8
): TalentCandidate[] {
  const rng = seededRandom(day * 7919 + refreshCount * 1301 + 42);
  const eraTier = getEraTalentMultiplier(era);

  const ministriesShuffled = [...MINISTRY_ORDER];
  for (let i = ministriesShuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ministriesShuffled[i], ministriesShuffled[j]] = [ministriesShuffled[j], ministriesShuffled[i]];
  }

  const bureauPool: TalentDepartmentId[] = [
    'agriculture',
    'mining',
    'building',
    'cooking',
    'military',
    'trade',
    'fishery',
    'science',
    'naval',
  ];
  for (let i = bureauPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bureauPool[i], bureauPool[j]] = [bureauPool[j], bureauPool[i]];
  }

  // Always include 1 Chancellor candidate, 4 Six-Ministry specialists, and functional bureau specialists
  const pickedDepts: TalentDepartmentId[] = (
    [
      'chancellor' as TalentDepartmentId,
      ...ministriesShuffled.slice(0, 4),
      ...bureauPool,
    ] as TalentDepartmentId[]
  ).slice(0, Math.max(6, count));

  return pickedDepts.map((dept, i) =>
    buildTalentCandidate(
      dept,
      day,
      refreshCount,
      i,
      eraTier,
      rng,
      dept === 'chancellor' ? 3 : undefined
    )
  );
}

export function createInitialTalentMarket(day: number, era: EraId): TalentMarketState {
  return {
    lastRefreshDay: day,
    refreshCount: 0,
    candidates: generateTalentCandidates(day, 0, era, 8),
    hired: [],
    directors: {},
    lastPayrollDay: day,
    lastPayrollWarning: null,
    lastAutoLog: null,
  };
}

export function dedupeHiredMinisters(
  market: TalentMarketState,
  feudal?: {
    heirId?: string | null;
    heirName?: string | null;
    regency?: { regentTalentId?: string | null; regentName?: string | null } | null;
    cabinet?: { leftChancellorId?: string | null; rightChancellorId?: string | null } | null;
    cities?: Array<{ governorTalentId?: string | null; militaryGeneralTalentId?: string | null }>;
    customDepartments?: Array<{ directorTalentId?: string | null }>;
    spyAgency?: { directorTalentId?: string | null } | null;
  } | null
): number {
  if (!Array.isArray(market.hired) || market.hired.length <= 1) return 0;

  const byName = new Map<string, TalentCandidate[]>();
  for (const tal of market.hired) {
    const key = tal.name.trim();
    const list = byName.get(key) ?? [];
    list.push(tal);
    byName.set(key, list);
  }

  const remap = new Map<string, string>();
  const kept: TalentCandidate[] = [];
  let removedCount = 0;

  for (const [, group] of byName) {
    if (group.length === 1) {
      kept.push(group[0]);
      continue;
    }
    // Keep highest stars / bonusPct / non-arrested record; if tied, prefer currently assigned director
    const directorSet = new Set(Object.values(market.directors ?? {}).filter(Boolean));
    const sorted = [...group].sort((a, b) => {
      const aArr = a.arrested ? 1 : 0;
      const bArr = b.arrested ? 1 : 0;
      if (aArr !== bArr) return aArr - bArr;
      if (b.stars !== a.stars) return b.stars - a.stars;
      if (b.bonusPct !== a.bonusPct) return b.bonusPct - a.bonusPct;
      const aDir = directorSet.has(a.id) ? 1 : 0;
      const bDir = directorSet.has(b.id) ? 1 : 0;
      if (bDir !== aDir) return bDir - aDir;
      return (a.hiredAt ?? 0) - (b.hiredAt ?? 0);
    });
    const winner = sorted[0];
    for (const loser of sorted.slice(1)) {
      remap.set(loser.id, winner.id);
      if (!winner.assignedDepartment && loser.assignedDepartment) {
        winner.assignedDepartment = loser.assignedDepartment;
      }
      if ((loser.loyalty ?? 0) > (winner.loyalty ?? 0)) winner.loyalty = loser.loyalty;
      if ((loser.trust ?? 0) > (winner.trust ?? 0)) winner.trust = loser.trust;
      removedCount += 1;
    }
    kept.push(winner);
  }

  if (removedCount === 0) return 0;

  market.hired = kept;

  // Remap all references cleanly so zero offices or regencies are lost
  for (const dept of Object.keys(market.directors) as TalentDepartmentId[]) {
    const id = market.directors[dept];
    if (id && remap.has(id)) {
      market.directors[dept] = remap.get(id)!;
      const w = kept.find((k) => k.id === market.directors[dept]);
      if (w && !w.assignedDepartment) w.assignedDepartment = dept;
    }
  }
  if (feudal) {
    if (feudal.heirId && remap.has(feudal.heirId)) feudal.heirId = remap.get(feudal.heirId)!;
    if (feudal.regency?.regentTalentId && remap.has(feudal.regency.regentTalentId)) {
      feudal.regency.regentTalentId = remap.get(feudal.regency.regentTalentId)!;
    }
    if (feudal.cabinet) {
      if (feudal.cabinet.leftChancellorId && remap.has(feudal.cabinet.leftChancellorId)) {
        feudal.cabinet.leftChancellorId = remap.get(feudal.cabinet.leftChancellorId)!;
      }
      if (feudal.cabinet.rightChancellorId && remap.has(feudal.cabinet.rightChancellorId)) {
        feudal.cabinet.rightChancellorId = remap.get(feudal.cabinet.rightChancellorId)!;
      }
    }
    for (const city of feudal.cities ?? []) {
      if (city.governorTalentId && remap.has(city.governorTalentId)) {
        city.governorTalentId = remap.get(city.governorTalentId)!;
      }
      if (city.militaryGeneralTalentId && remap.has(city.militaryGeneralTalentId)) {
        city.militaryGeneralTalentId = remap.get(city.militaryGeneralTalentId)!;
      }
    }
    for (const cd of feudal.customDepartments ?? []) {
      if (cd.directorTalentId && remap.has(cd.directorTalentId)) {
        cd.directorTalentId = remap.get(cd.directorTalentId)!;
      }
    }
    if (feudal.spyAgency?.directorTalentId && remap.has(feudal.spyAgency.directorTalentId)) {
      feudal.spyAgency.directorTalentId = remap.get(feudal.spyAgency.directorTalentId)!;
    }
  }

  // Also remove already-hired names from market candidate shelf to prevent re-recruiting duplicates
  const hiredNames = new Set(kept.map((t) => t.name.trim()));
  market.candidates = market.candidates.filter((c) => !hiredNames.has(c.name.trim()));
  return removedCount;
}

export function ensureTalentMarket(island: Pick<IslandState, 'day' | 'civilization'>): TalentMarketState {
  const existing = island.civilization.talentMarket;
  if (
    existing &&
    Array.isArray(existing.candidates) &&
    Array.isArray(existing.hired) &&
    existing.directors &&
    typeof existing.directors === 'object'
  ) {
    dedupeHiredMinisters(existing, island.civilization.feudal);
    // Non-destructive top-up for saves migrating into Three Provinces & Six Ministries:
    // Keep all existing candidates, hired officials (including Shen Feng!), and directors intact,
    // and ensure Court candidates (Chancellor + Ministries) appear in the market shelf if missing.
    const hasCourtCand = existing.candidates.some(
      (c) => c.department === 'chancellor' || MINISTRY_ORDER.includes(c.department as MinistryId)
    );
    if (!hasCourtCand && existing.candidates.length <= 6) {
      const hiredNames = new Set(existing.hired.map((h) => h.name.trim()));
      const existingNames = new Set(existing.candidates.map((c) => c.name.trim()));
      const eraTier = getEraTalentMultiplier(island.civilization.era ?? 'feudal');
      const rng = seededRandom((island.day ?? 18) * 3571 + existing.refreshCount * 97 + 19);
      const courtSeedDepts: TalentDepartmentId[] = ['chancellor', 'personnel', 'war', 'justice'];
      const additions = courtSeedDepts
        .map((dept, i) =>
          buildTalentCandidate(
            dept,
            island.day ?? 18,
            existing.refreshCount,
            20 + i,
            eraTier,
            rng,
            dept === 'chancellor' ? 3 : undefined
          )
        )
        .filter((c) => !hiredNames.has(c.name.trim()) && !existingNames.has(c.name.trim()));
      existing.candidates = [...additions, ...existing.candidates];
    }
    return existing;
  }
  return createInitialTalentMarket(island.day ?? 1, island.civilization.era ?? 'primitive');
}

export interface TalentDepartmentBonuses {
  chancellorPct: number;
  chancellorActive: boolean;
  chancellorLowLoyalty: boolean;
  chancellorCoordMult: number;
  personnelPct: number;
  revenuePct: number;
  ritesPct: number;
  warPct: number;
  justicePct: number;
  worksPct: number;
  agriculturePct: number;
  miningPct: number;
  buildingPct: number;
  cookingPct: number;
  militaryPct: number;
  tradePct: number;
  fisheryPct: number;
  sciencePct: number;
  navalPct: number;
  directorsByDept: Partial<Record<TalentDepartmentId, TalentCandidate>>;
  activeCount: number;
  ministryActiveCount: number;
}

export function getDirectorEffectiveBonus(
  talent: TalentCandidate,
  dept: TalentDepartmentId
): number {
  const baseEff =
    talent.department === dept ? talent.bonusPct : Math.max(5, Math.round(talent.bonusPct * 0.7));
  const rankMult = TALENT_RANK_META[talent.rank ?? 'clerk'].bonusMult;
  const loyaltyMult = (talent.loyalty ?? 78) < 45 ? 0.5 : (talent.loyalty ?? 78) < 60 ? 0.8 : 1.0;
  const sickMult = talent.sick ? 0.75 : 1.0;
  return Math.max(3, Math.round(baseEff * rankMult * loyaltyMult * sickMult));
}

export function computeTalentBonuses(market?: TalentMarketState | null): TalentDepartmentBonuses {
  const result: TalentDepartmentBonuses = {
    chancellorPct: 0,
    chancellorActive: false,
    chancellorLowLoyalty: false,
    chancellorCoordMult: 0.85, // vacant chancellor coordination penalty (-15%)
    personnelPct: 0,
    revenuePct: 0,
    ritesPct: 0,
    warPct: 0,
    justicePct: 0,
    worksPct: 0,
    agriculturePct: 0,
    miningPct: 0,
    buildingPct: 0,
    cookingPct: 0,
    militaryPct: 0,
    tradePct: 0,
    fisheryPct: 0,
    sciencePct: 0,
    navalPct: 0,
    directorsByDept: {},
    activeCount: 0,
    ministryActiveCount: 0,
  };
  if (!market || !Array.isArray(market.hired) || !market.directors) return result;

  const byId = new Map<string, TalentCandidate>();
  for (const t of market.hired) {
    byId.set(t.id, t);
  }

  // Evaluate Chancellor first because Chancellor boosts or penalizes the Six Ministries!
  const chancellorId = market.directors.chancellor;
  const chancellorTal = chancellorId ? byId.get(chancellorId) : undefined;
  if (chancellorTal) {
    result.directorsByDept.chancellor = chancellorTal;
    result.activeCount += 1;
    const rawChanPct = getDirectorEffectiveBonus(chancellorTal, 'chancellor');
    const chanLoyalty = chancellorTal.loyalty ?? 78;
    result.chancellorPct = rawChanPct;
    result.chancellorActive = true;
    result.chancellorLowLoyalty = chanLoyalty < 45;
    result.chancellorCoordMult =
      chanLoyalty < 45 ? 0.85 : Number((1 + Math.min(0.35, rawChanPct / 100)).toFixed(2));
  }

  for (const dept of TALENT_DEPARTMENT_ORDER) {
    if (dept === 'chancellor') continue;
    const talId = market.directors[dept];
    if (!talId) continue;
    const tal = byId.get(talId);
    if (!tal) continue;
    const effectivePct = getDirectorEffectiveBonus(tal, dept);
    const meta = TALENT_DEPARTMENTS[dept];
    const scaledMinistryPct =
      meta.category === 'ministry'
        ? Math.max(2, Math.round(effectivePct * result.chancellorCoordMult))
        : effectivePct;

    result.directorsByDept[dept] = tal;
    result.activeCount += 1;
    if (meta.category === 'ministry') result.ministryActiveCount += 1;

    switch (dept) {
      case 'personnel':
        result.personnelPct = scaledMinistryPct;
        break;
      case 'revenue':
        result.revenuePct = scaledMinistryPct;
        break;
      case 'rites':
        result.ritesPct = scaledMinistryPct;
        break;
      case 'war':
        result.warPct = scaledMinistryPct;
        break;
      case 'justice':
        result.justicePct = scaledMinistryPct;
        break;
      case 'works':
        result.worksPct = scaledMinistryPct;
        break;
      case 'agriculture':
        result.agriculturePct = effectivePct;
        break;
      case 'mining':
        result.miningPct = effectivePct;
        break;
      case 'building':
        result.buildingPct = effectivePct;
        break;
      case 'cooking':
        result.cookingPct = effectivePct;
        break;
      case 'military':
        result.militaryPct = effectivePct;
        break;
      case 'trade':
        result.tradePct = effectivePct;
        break;
      case 'fishery':
        result.fisheryPct = effectivePct;
        break;
      case 'science':
        result.sciencePct = effectivePct;
        break;
      case 'naval':
        result.navalPct = effectivePct;
        break;
    }
  }

  return result;
}

export function tryPayTalentCostFromTreasuryOrBag(
  treasury: CivilizationTreasury,
  inventory: Inventory | null | undefined,
  cost: { gold?: number; food?: number; wood?: number }
): { ok: boolean; paidMode: 'gold' | 'supplies' | 'none'; summary: string } {
  const goldNeed = cost.gold ?? 0;
  const foodNeed = cost.food ?? 0;
  const woodNeed = cost.wood ?? 0;

  if (goldNeed > 0 && treasury.gold >= goldNeed) {
    treasury.gold -= goldNeed;
    return { ok: true, paidMode: 'gold', summary: `國庫 ${goldNeed} 金礦` };
  }
  if (goldNeed > 0 && inventory && inventory.gold >= goldNeed) {
    inventory.gold -= goldNeed;
    return { ok: true, paidMode: 'gold', summary: `背包 ${goldNeed} 金礦` };
  }
  if (foodNeed > 0 || woodNeed > 0) {
    const tFood = treasury.food ?? 0;
    const tWood = treasury.wood ?? 0;
    if (tFood >= foodNeed && tWood >= woodNeed) {
      treasury.food -= foodNeed;
      treasury.wood -= woodNeed;
      const parts = [foodNeed > 0 ? `糧食 ${foodNeed}` : '', woodNeed > 0 ? `原木 ${woodNeed}` : ''].filter(Boolean);
      return { ok: true, paidMode: 'supplies', summary: `國庫 ${parts.join('、')}` };
    }
    const totalFood = tFood + (inventory?.food ?? 0);
    const totalWood = tWood + (inventory?.wood ?? 0);
    if (inventory && totalFood >= foodNeed && totalWood >= woodNeed) {
      let remFood = foodNeed;
      const takeTFood = Math.min(treasury.food, remFood);
      treasury.food -= takeTFood;
      remFood -= takeTFood;
      inventory.food -= remFood;

      let remWood = woodNeed;
      const takeTWood = Math.min(treasury.wood, remWood);
      treasury.wood -= takeTWood;
      remWood -= takeTWood;
      inventory.wood -= remWood;

      const parts = [foodNeed > 0 ? `糧食 ${foodNeed}` : '', woodNeed > 0 ? `原木 ${woodNeed}` : ''].filter(Boolean);
      return { ok: true, paidMode: 'supplies', summary: `國庫+背包 ${parts.join('、')}` };
    }
  }

  return { ok: false, paidMode: 'none', summary: '' };
}

export interface PayrollResult {
  paidCount: number;
  unpaidNames: string[];
  spentGold: number;
  spentFood: number;
  warning: string | null;
}

export function processDailyTalentPayroll(
  market: TalentMarketState,
  treasury: CivilizationTreasury,
  fallbackBag: Inventory | null | undefined,
  day: number
): PayrollResult {
  let paidCount = 0;
  let spentGold = 0;
  let spentFood = 0;
  const unpaidNames: string[] = [];

  for (const tal of market.hired) {
    const isDirector = Object.values(market.directors).includes(tal.id);
    const goldNeed = isDirector ? tal.dailySalaryGold : 0;
    const foodNeed = isDirector ? tal.dailySalaryFood : Math.max(4, Math.floor(tal.dailySalaryFood * 0.5));

    let paid = false;
    if (goldNeed > 0 && treasury.gold >= goldNeed) {
      treasury.gold -= goldNeed;
      spentGold += goldNeed;
      paid = true;
    } else if (treasury.food >= foodNeed) {
      treasury.food -= foodNeed;
      spentFood += foodNeed;
      paid = true;
    } else if (fallbackBag && fallbackBag.food >= foodNeed) {
      fallbackBag.food -= foodNeed;
      spentFood += foodNeed;
      paid = true;
    } else if (goldNeed > 0 && fallbackBag && fallbackBag.gold >= goldNeed) {
      fallbackBag.gold -= goldNeed;
      spentGold += goldNeed;
      paid = true;
    }

    if (paid) {
      paidCount += 1;
      tal.unpaidDays = 0;
    } else {
      tal.unpaidDays = (tal.unpaidDays ?? 0) + 1;
      unpaidNames.push(tal.name);
    }
  }

  market.lastPayrollDay = day;
  const warning =
    unpaidNames.length > 0
      ? `第 ${day} 天薪金不足，暫欠：${unpaidNames.join('、')}（不會自動解僱，請補充國庫金礦或糧食）`
      : null;
  market.lastPayrollWarning = warning;

  return { paidCount, unpaidNames, spentGold, spentFood, warning };
}

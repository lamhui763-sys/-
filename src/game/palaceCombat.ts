// Real-Time In-Palace Defense & Tactical Combat Engine
// Runs live inside the 3200x1800 walkable Imperial Palace Interior:
// real positions, pathing through gates/archways, gate HP & breaching, guards following & defending,
// emperor melee swings, damage numbers, slash arcs, and formidable rebel general assessment.

import {
  clampPalacePosition,
  getPalaceRoomAt,
  PALACE_GATE_MAP,
  PALACE_GATES,
  PALACE_INTERIOR_H,
  PALACE_INTERIOR_W,
  type PalaceGateId,
} from './storybookMap';
import { computeRoyalGuardEscortCount } from '../shared/governance';
import type { IslandState, MinisterRebellionEvent, TalentCandidate } from '../shared/types';

export type PalacePostId =
  | 'escort'
  | 'throne'
  | 'wumen'
  | 'study_door'
  | 'bedchamber_door'
  | 'west_arch'
  | 'east_arch'
  | 'garden';

export type PalaceCombatScenario = 'none' | 'drill_assassins' | 'drill_rebellion' | 'real_rebellion';

export interface PalaceGateState {
  id: PalaceGateId;
  closed: boolean;
  hp: number;
  maxHp: number;
  breached: boolean;
  hitFlashTimer: number;
}

export interface PalaceCombatUnit {
  id: string;
  name: string;
  title: string;
  side: 'defender' | 'attacker';
  kind: 'royal_guard' | 'loyal_general' | 'palace_soldier' | 'rebel_general' | 'rebel_soldier' | 'assassin';
  x: number;
  y: number;
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  atkRange: number;
  atkCooldown: number;
  atkInterval: number;
  moveSpeed: number;
  homeX: number;
  homeY: number;
  post?: PalacePostId;
  hitFlashTimer: number;
  swingTimer: number;
  swingAngle: number;
  alive: boolean;
  /** True for mighty rebel leaders who rally loyal troops and require multi-general response */
  isFormidable?: boolean;
}

export interface PalaceCombatFx {
  kind: 'dmg' | 'slash' | 'spark' | 'banner';
  x: number;
  y: number;
  vy?: number;
  text?: string;
  color: string;
  angle?: number;
  radius?: number;
  life: number;
  maxLife: number;
}

export interface PalaceCombatResult {
  outcome: 'victory' | 'defeat' | 'aborted';
  scenario: PalaceCombatScenario;
  isDrill: boolean;
  rebellionId?: string | null;
  defendersAlive: number;
  defendersLost: number;
  attackersDefeated: number;
  gatesBreached: number;
  durationSec: number;
  summary: string;
}

export interface PalaceCombatState {
  scenario: PalaceCombatScenario;
  active: boolean;
  isDrill: boolean;
  rebellionId: string | null;
  elapsedSec: number;
  emperorHp: number;
  emperorMaxHp: number;
  emperorAtkCooldown: number;
  emperorSwingTimer: number;
  emperorSwingAngle: number;
  emperorHitFlash: number;
  gates: Record<PalaceGateId, PalaceGateState>;
  guardAssignments: Record<PalacePostId, number>;
  units: PalaceCombatUnit[];
  fx: PalaceCombatFx[];
  lastResult: PalaceCombatResult | null;
  pendingSyncResult: PalaceCombatResult | null;
  log: string[];
}

export interface RebelAssessment {
  leaderName: string;
  leaderTitle: string;
  leaderPower: number;
  rebelArmySize: number;
  recommendedTroops: number;
  recommendedGenerals: number;
  recommendedGold: number;
  recommendedFood: number;
  likelyDefectors: Array<{ name: string; loyalty: number; ambition: number; riskPct: number }>;
  warningText: string;
}

const ppx = (pct: number) => Math.round((pct / 100) * PALACE_INTERIOR_W);
const ppy = (pct: number) => Math.round((pct / 100) * PALACE_INTERIOR_H);

export const PALACE_POST_COORDS: Record<PalacePostId, { x: number; y: number; label: string }> = {
  escort: { x: ppx(50.0), y: ppy(46.5), label: '隨駕護衛' },
  throne: { x: ppx(50.0), y: ppy(26.5), label: '太和朝堂' },
  wumen: { x: ppx(60.2), y: ppy(87.2), label: '午門宮門' },
  study_door: { x: ppx(32.5), y: ppy(46.0), label: '御書房朱門' },
  bedchamber_door: { x: ppx(67.2), y: ppy(46.5), label: '乾清宮朱門' },
  west_arch: { x: ppx(36.5), y: ppy(53.2), label: '西花園拱門' },
  east_arch: { x: ppx(65.0), y: ppy(53.2), label: '東花園拱門' },
  garden: { x: ppx(52.5), y: ppy(74.0), label: '御花園' },
};

export function createInitialPalaceCombatState(island?: IslandState): PalaceCombatState {
  const escortCount = island ? computeRoyalGuardEscortCount(island) : 2;
  const gates = {} as Record<PalaceGateId, PalaceGateState>;
  for (const g of PALACE_GATES) {
    gates[g.id] = {
      id: g.id,
      closed: false,
      hp: g.maxHp,
      maxHp: g.maxHp,
      breached: false,
      hitFlashTimer: 0,
    };
  }
  return {
    scenario: 'none',
    active: false,
    isDrill: true,
    rebellionId: null,
    elapsedSec: 0,
    emperorHp: 180,
    emperorMaxHp: 180,
    emperorAtkCooldown: 0,
    emperorSwingTimer: 0,
    emperorSwingAngle: 0,
    emperorHitFlash: 0,
    gates,
    guardAssignments: {
      escort: escortCount,
      throne: 2,
      wumen: 2,
      study_door: 1,
      bedchamber_door: 1,
      west_arch: 1,
      east_arch: 1,
      garden: 1,
    },
    units: [],
    fx: [],
    lastResult: null,
    pendingSyncResult: null,
    log: [],
  };
}

export function getClosedGateIds(state: PalaceCombatState): Set<PalaceGateId> {
  const set = new Set<PalaceGateId>();
  for (const g of PALACE_GATES) {
    const st = state.gates[g.id];
    if (st && st.closed && !st.breached && st.hp > 0) set.add(g.id);
  }
  return set;
}

export function assessFormidableRebellion(island: IslandState): RebelAssessment {
  const hired: TalentCandidate[] = (island.civilization.talentMarket?.hired ?? []).filter((t) => !t.arrested);
  // Pick highest-power military/ambitious official as hypothetical formidable rebel general
  const sorted = [...hired].sort((a, b) => {
    const scoreA = (a.privatePower ?? 15) + (a.ambition ?? 45) + (a.bonusPct ?? 10) - (a.loyalty ?? 70) * 0.6;
    const scoreB = (b.privatePower ?? 15) + (b.ambition ?? 45) + (b.bonusPct ?? 10) - (b.loyalty ?? 70) * 0.6;
    return scoreB - scoreA;
  });
  const leader = sorted[0];
  const leaderName = leader?.name ?? '鎮邊猛將';
  const leaderTitle = leader?.title ?? '叛軍先鋒';
  const rawPower = leader ? 620 + (leader.bonusPct ?? 20) * 14 + (leader.privatePower ?? 30) * 11 : 1200;
  const armyUnits = island.civilization.feudal?.order.armyCount ?? 40;
  const rebelArmySize = Math.max(12, Math.round(armyUnits * 0.35 + (leader?.privatePower ?? 25) * 0.2));

  const likelyDefectors = sorted
    .slice(1)
    .map((m) => {
      const loyalty = m.loyalty ?? 70;
      const ambition = m.ambition ?? 40;
      const riskPct = Math.max(
        5,
        Math.min(92, Math.round((100 - loyalty) * 0.72 + ambition * 0.42 + (m.privatePower ?? 15) * 0.28 - (m.trust ?? 65) * 0.25))
      );
      return { name: m.name, loyalty, ambition, riskPct };
    })
    .filter((d) => d.riskPct >= 30)
    .slice(0, 4);

  const recommendedTroops = Math.max(24, Math.round(rebelArmySize * 1.8));
  const recommendedGenerals = likelyDefectors.length >= 2 ? 3 : 2;
  const recommendedGold = Math.round(recommendedTroops * 18 + 250);
  const recommendedFood = Math.round(recommendedTroops * 95 + 1200);

  return {
    leaderName,
    leaderTitle,
    leaderPower: Math.round(rawPower),
    rebelArmySize,
    recommendedTroops,
    recommendedGenerals,
    recommendedGold,
    recommendedFood,
    likelyDefectors,
    warningText: `若「${leaderName}」舉兵反叛，其部曲死忠且戰力強橫，須動員至少 ${recommendedGenerals} 名忠臣將領、${recommendedTroops} 隊兵力與充足糧餉方可平定，並防其他搖擺將領倒戈！`,
  };
}

function buildDefenderUnits(
  state: PalaceCombatState,
  island: IslandState,
  emperorX: number,
  emperorY: number
): PalaceCombatUnit[] {
  const units: PalaceCombatUnit[] = [];
  const escortCount = Math.max(2, Math.min(4, state.guardAssignments.escort || computeRoyalGuardEscortCount(island)));
  const offsets = [
    { dx: -56, dy: 26 },
    { dx: 56, dy: 26 },
    { dx: -42, dy: -36 },
    { dx: 42, dy: -36 },
  ];

  // Escorting Royal Guards directly flanking Emperor
  for (let i = 0; i < escortCount; i++) {
    const off = offsets[i];
    const cl = clampPalacePosition(emperorX + off.dx, emperorY + off.dy, emperorX, emperorY);
    units.push({
      id: `guard_escort_${i}`,
      name: `御林護衛 ${i + 1}`,
      title: '隨駕護衛',
      side: 'defender',
      kind: 'royal_guard',
      x: cl.x,
      y: cl.y,
      facing: 1,
      radius: 20,
      hp: 135,
      maxHp: 135,
      atk: 19,
      atkRange: 72,
      atkCooldown: 0,
      atkInterval: 0.72,
      moveSpeed: 245,
      homeX: off.dx,
      homeY: off.dy,
      post: 'escort',
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
    });
  }

  // Stationed defenders across gates, throne hall, and garden
  const posts: PalacePostId[] = ['throne', 'wumen', 'study_door', 'bedchamber_door', 'west_arch', 'east_arch', 'garden'];
  let idx = 0;
  for (const post of posts) {
    const count = Math.max(0, Math.min(4, state.guardAssignments[post] ?? 0));
    const base = PALACE_POST_COORDS[post];
    for (let i = 0; i < count; i++) {
      const ox = (i - (count - 1) / 2) * 48;
      const oy = (i % 2 === 0 ? -1 : 1) * 14;
      const cl = clampPalacePosition(base.x + ox, base.y + oy, base.x, base.y);
      units.push({
        id: `soldier_${post}_${i}`,
        name: `${base.label}衛兵`,
        title: post === 'throne' ? '禁軍親衛' : '守門禁軍',
        side: 'defender',
        kind: post === 'throne' ? 'royal_guard' : 'palace_soldier',
        x: cl.x,
        y: cl.y,
        facing: 1,
        radius: 19,
        hp: post === 'throne' ? 130 : 105,
        maxHp: post === 'throne' ? 130 : 105,
        atk: post === 'throne' ? 18 : 14,
        atkRange: 68,
        atkCooldown: 0,
        atkInterval: 0.85,
        moveSpeed: 195,
        homeX: cl.x,
        homeY: cl.y,
        post,
        hitFlashTimer: 0,
        swingTimer: 0,
        swingAngle: 0,
        alive: true,
      });
      idx++;
    }
  }

  // One loyal minister/general champion rallying in 太和朝堂 if hired!
  const loyalMin = (island.civilization.talentMarket?.hired ?? []).find(
    (t) => !t.arrested && (t.loyalty ?? 70) >= 65
  );
  if (loyalMin) {
    units.push({
      id: `loyal_gen_${loyalMin.id}`,
      name: loyalMin.name,
      title: '忠臣統領',
      side: 'defender',
      kind: 'loyal_general',
      x: ppx(47.2),
      y: ppy(31.5),
      facing: 1,
      radius: 22,
      hp: 210,
      maxHp: 210,
      atk: 26,
      atkRange: 80,
      atkCooldown: 0,
      atkInterval: 0.78,
      moveSpeed: 210,
      homeX: ppx(47.2),
      homeY: ppy(31.5),
      post: 'throne',
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
    });
  }
  return units;
}

export function startPalaceDrill(
  state: PalaceCombatState,
  scenario: 'drill_assassins' | 'drill_rebellion',
  island: IslandState,
  emperorX: number,
  emperorY: number
): void {
  state.scenario = scenario;
  state.active = true;
  state.isDrill = true;
  state.elapsedSec = 0;
  state.emperorHp = state.emperorMaxHp;
  state.emperorAtkCooldown = 0;
  state.emperorHitFlash = 0;
  state.lastResult = null;
  state.fx = [];
  state.log = [];

  // Restore damaged gates cleanly at the start of a safe drill (keep user's open/closed toggle!)
  for (const g of PALACE_GATES) {
    const st = state.gates[g.id];
    st.hp = g.maxHp;
    st.breached = false;
    st.hitFlashTimer = 0;
  }

  const defenders = buildDefenderUnits(state, island, emperorX, emperorY);
  const attackers: PalaceCombatUnit[] = [];

  if (scenario === 'drill_assassins') {
    const spawnSpots = [
      { x: ppx(45.0), y: ppy(34.5), name: '黑衣刺客・甲' },
      { x: ppx(55.5), y: ppy(34.5), name: '黑衣刺客・乙' },
      { x: ppx(35.0), y: ppy(48.0), name: '西廊影衛' },
      { x: ppx(65.0), y: ppy(48.0), name: '東廊影衛' },
      { x: ppx(48.5), y: ppy(72.0), name: '潛園死士' },
    ];
    spawnSpots.forEach((sp, i) => {
      attackers.push({
        id: `assassin_${i}`,
        name: sp.name,
        title: '刺客死士',
        side: 'attacker',
        kind: 'assassin',
        x: sp.x,
        y: sp.y,
        facing: -1,
        radius: 19,
        hp: 115,
        maxHp: 115,
        atk: 16,
        atkRange: 64,
        atkCooldown: 0.2 * i,
        atkInterval: 0.85,
        moveSpeed: 190,
        homeX: sp.x,
        homeY: sp.y,
        hitFlashTimer: 0,
        swingTimer: 0,
        swingAngle: 0,
        alive: true,
      });
    });
    state.log.unshift('⚠️【試演】5 名刺客潛入太和朝堂、東西迴廊與御花園，請親自走位與護衛迎戰！');
  } else {
    // Formidable Rebel General storming through 午門宮門!
    const assessment = assessFormidableRebellion(island);
    attackers.push({
      id: 'rebel_gen_boss',
      name: `叛將・${assessment.leaderName}（試演）`,
      title: '叛軍猛將',
      side: 'attacker',
      kind: 'rebel_general',
      x: ppx(60.2),
      y: ppy(94.2),
      facing: 1,
      radius: 26,
      hp: 360,
      maxHp: 360,
      atk: 29,
      atkRange: 84,
      atkCooldown: 0.3,
      atkInterval: 0.78,
      moveSpeed: 155,
      homeX: ppx(60.2),
      homeY: ppy(94.2),
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
      isFormidable: true,
    });
    const troops = [
      { x: ppx(56.5), y: ppy(93.8) },
      { x: ppx(64.0), y: ppy(93.8) },
      { x: ppx(54.5), y: ppy(89.5) },
      { x: ppx(66.0), y: ppy(89.5) },
      { x: ppx(58.0), y: ppy(86.2) },
    ];
    troops.forEach((sp, i) => {
      const cl = clampPalacePosition(sp.x, sp.y, ppx(60.2), ppy(94.2));
      attackers.push({
        id: `rebel_sol_${i}`,
        name: `叛軍死忠甲士 ${i + 1}`,
        title: '精銳叛兵',
        side: 'attacker',
        kind: 'rebel_soldier',
        x: cl.x,
        y: cl.y,
        facing: 1,
        radius: 19,
        hp: 125,
        maxHp: 125,
        atk: 15,
        atkRange: 66,
        atkCooldown: 0.25 * (i % 3),
        atkInterval: 0.88,
        moveSpeed: 148,
        homeX: cl.x,
        homeY: cl.y,
        hitFlashTimer: 0,
        swingTimer: 0,
        swingAngle: 0,
        alive: true,
      });
    });
    state.log.unshift(
      `🔥【試演】猛將「${assessment.leaderName}」率叛軍自午門強攻入宮！若宮門已關，敵軍會先砍破宮門！`
    );
  }

  state.units = [...defenders, ...attackers];
}

/**
 * Starts a REAL minister/general rebellion siege inside the Imperial Palace!
 * Unlike drills, outcomes permanently update the live save via resolve_minister_rebellion.
 */
export function startRealPalaceRebellion(
  state: PalaceCombatState,
  rebellion: MinisterRebellionEvent,
  island: IslandState,
  emperorX: number,
  emperorY: number,
  extraReinforcementTroops = 0
): void {
  state.scenario = 'real_rebellion';
  state.active = true;
  state.isDrill = false;
  state.rebellionId = rebellion.id;
  state.elapsedSec = 0;
  state.emperorHp = state.emperorMaxHp;
  state.emperorAtkCooldown = 0;
  state.emperorHitFlash = 0;
  state.lastResult = null;
  state.pendingSyncResult = null;
  state.fx = [];
  state.log = [];

  const traitorIds = new Set<string>([rebellion.leaderId, ...(rebellion.defectorIds ?? [])]);
  const defenders = buildDefenderUnits(state, island, emperorX, emperorY).filter(
    (u) => !traitorIds.has(u.id.replace('loyal_gen_', ''))
  );

  // Add mobilized loyal reinforcement soldiers right behind the Emperor/Throne
  const bonusUnits = Math.max(0, Math.min(8, extraReinforcementTroops));
  for (let i = 0; i < bonusUnits; i++) {
    const ox = ((i % 4) - 1.5) * 44;
    const oy = Math.floor(i / 4) * 34 + 36;
    const cl = clampPalacePosition(ppx(50.0) + ox, ppy(31.0) + oy, ppx(50.0), ppy(31.0));
    defenders.push({
      id: `reinforce_sol_${i}`,
      name: `勤王精兵 ${i + 1}`,
      title: '勤王援軍',
      side: 'defender',
      kind: 'royal_guard',
      x: cl.x,
      y: cl.y,
      facing: 1,
      radius: 19,
      hp: 145,
      maxHp: 145,
      atk: 20,
      atkRange: 72,
      atkCooldown: 0,
      atkInterval: 0.72,
      moveSpeed: 225,
      homeX: cl.x,
      homeY: cl.y,
      post: 'throne',
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
    });
  }

  // Rally additional loyal generals (never include the rebel leader or defectors!)
  const loyalOthers = (island.civilization.talentMarket?.hired ?? []).filter(
    (t) => !t.arrested && !traitorIds.has(t.id) && (t.loyalty ?? 70) >= 60
  );
  const existingDefIds = new Set(defenders.map((d) => d.id));
  loyalOthers.slice(0, 2).forEach((gen, i) => {
    const gid = `loyal_gen_${gen.id}`;
    if (existingDefIds.has(gid)) return;
    const cl = clampPalacePosition(ppx(i === 0 ? 52.8 : 48.0), ppy(31.8 + i * 2.5), ppx(50.0), ppy(32.0));
    defenders.push({
      id: gid,
      name: gen.name,
      title: '勤王忠臣',
      side: 'defender',
      kind: 'loyal_general',
      x: cl.x,
      y: cl.y,
      facing: 1,
      radius: 22,
      hp: 215,
      maxHp: 215,
      atk: 26,
      atkRange: 80,
      atkCooldown: 0,
      atkInterval: 0.76,
      moveSpeed: 215,
      homeX: cl.x,
      homeY: cl.y,
      post: 'throne',
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
    });
  });

  // Formidable Rebel General Boss scaling directly from real rebellion stats!
  const ability = rebellion.generalAbility ?? 65;
  const bossHp = Math.max(380, Math.min(920, Math.round(320 + ability * 5.2 + rebellion.rebelPower * 0.45)));
  const bossAtk = Math.max(26, Math.min(48, Math.round(20 + ability * 0.24)));
  const attackers: PalaceCombatUnit[] = [
    {
      id: `rebel_boss_${rebellion.leaderId}`,
      name: `叛將・${rebellion.leaderName}`,
      title: '叛軍元兇',
      side: 'attacker',
      kind: 'rebel_general',
      x: ppx(60.2),
      y: ppy(94.4),
      facing: 1,
      radius: 27,
      hp: bossHp,
      maxHp: bossHp,
      atk: bossAtk,
      atkRange: 88,
      atkCooldown: 0.25,
      atkInterval: 0.74,
      moveSpeed: 158,
      homeX: ppx(60.2),
      homeY: ppy(94.4),
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
      isFormidable: true,
    },
  ];

  // Real defector generals joining the assault!
  (rebellion.defectorNames ?? []).slice(0, 3).forEach((dName, i) => {
    const cl = clampPalacePosition(ppx(55.5 + i * 4.5), ppy(93.8), ppx(60.2), ppy(94.4));
    attackers.push({
      id: `rebel_defector_${i}`,
      name: `倒戈・${dName}`,
      title: '叛軍副將',
      side: 'attacker',
      kind: 'rebel_general',
      x: cl.x,
      y: cl.y,
      facing: 1,
      radius: 23,
      hp: 260,
      maxHp: 260,
      atk: 23,
      atkRange: 76,
      atkCooldown: 0.35 + i * 0.15,
      atkInterval: 0.8,
      moveSpeed: 156,
      homeX: cl.x,
      homeY: cl.y,
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
      isFormidable: true,
    });
  });

  // Loyal rebel elite troops breaching 午門宮門
  const troopCount = Math.max(5, Math.min(10, Math.round((rebellion.rebelArmyUnits ?? 10) * 0.55)));
  for (let i = 0; i < troopCount; i++) {
    const ox = ((i % 5) - 2) * 52;
    const oy = -Math.floor(i / 5) * 44;
    const cl = clampPalacePosition(ppx(60.2) + ox, ppy(94.2) + oy, ppx(60.2), ppy(94.2));
    attackers.push({
      id: `real_rebel_sol_${i}`,
      name: `叛軍死士 ${i + 1}`,
      title: '叛軍精銳',
      side: 'attacker',
      kind: 'rebel_soldier',
      x: cl.x,
      y: cl.y,
      facing: 1,
      radius: 19,
      hp: 140,
      maxHp: 140,
      atk: 17,
      atkRange: 66,
      atkCooldown: 0.2 * (i % 3),
      atkInterval: 0.84,
      moveSpeed: 152,
      homeX: cl.x,
      homeY: cl.y,
      hitFlashTimer: 0,
      swingTimer: 0,
      swingAngle: 0,
      alive: true,
    });
  }

  state.units = [...defenders, ...attackers];
  state.log.unshift(
    `🔥【真實叛變】「${rebellion.leaderName}」率叛軍直撲午門（戰力 ${rebellion.rebelPower}${(rebellion.defectorNames?.length ?? 0) > 0 ? `，倒戈：${rebellion.defectorNames!.join('、')}` : ''}）！此戰勝負將永久寫入存檔！`
  );
}

export function stopPalaceDrill(state: PalaceCombatState): void {
  if (state.active) {
    state.lastResult = {
      outcome: 'aborted',
      scenario: state.scenario,
      isDrill: state.isDrill,
      rebellionId: state.rebellionId,
      defendersAlive: state.units.filter((u) => u.side === 'defender' && u.alive).length,
      defendersLost: state.units.filter((u) => u.side === 'defender' && !u.alive).length,
      attackersDefeated: state.units.filter((u) => u.side === 'attacker' && !u.alive).length,
      gatesBreached: Object.values(state.gates).filter((g) => g.breached).length,
      durationSec: state.elapsedSec,
      summary: state.isDrill ? '已結束宮內試演戰鬥，所有宮門與護衛已復原。' : '已暫時退守（叛變尚未平定，請重新整軍入宮迎戰！）。',
    };
  }
  state.active = false;
  state.scenario = 'none';
  state.rebellionId = null;
  state.units = [];
  state.emperorHp = state.emperorMaxHp;
  for (const g of PALACE_GATES) {
    state.gates[g.id].hp = g.maxHp;
    state.gates[g.id].breached = false;
    state.gates[g.id].hitFlashTimer = 0;
  }
}

export function togglePalaceGate(state: PalaceCombatState, gateId: PalaceGateId): boolean {
  const g = state.gates[gateId];
  if (!g) return false;
  g.closed = !g.closed;
  if (!g.closed && g.breached) {
    g.breached = false;
    g.hp = g.maxHp;
  }
  return g.closed;
}

export function repairPalaceGate(state: PalaceCombatState, gateId: PalaceGateId): void {
  const g = state.gates[gateId];
  if (!g) return;
  g.hp = g.maxHp;
  g.breached = false;
}

export function setPalaceGuardAssignment(state: PalaceCombatState, post: PalacePostId, delta: number): void {
  const minVal = post === 'escort' ? 2 : 0;
  const maxVal = 4;
  state.guardAssignments[post] = Math.max(minVal, Math.min(maxVal, (state.guardAssignments[post] ?? 0) + delta));
}

export function emperorSwingAttack(
  state: PalaceCombatState,
  emperorX: number,
  emperorY: number,
  facing: number
): number {
  if (state.emperorAtkCooldown > 0) return 0;
  state.emperorAtkCooldown = 0.42;
  state.emperorSwingTimer = 0.24;

  // Pick direction toward closest attacker if within generous radius
  const aliveAttackers = state.units.filter((u) => u.side === 'attacker' && u.alive);
  let aimAngle = facing < 0 ? Math.PI : 0;
  let nearest: PalaceCombatUnit | null = null;
  let bestD = Infinity;
  for (const a of aliveAttackers) {
    const d = Math.hypot(a.x - emperorX, a.y - emperorY);
    if (d < bestD) {
      bestD = d;
      nearest = a;
    }
  }
  if (nearest && bestD <= 210) {
    aimAngle = Math.atan2(nearest.y - emperorY, nearest.x - emperorX);
  }
  state.emperorSwingAngle = aimAngle;

  state.fx.push({
    kind: 'slash',
    x: emperorX + Math.cos(aimAngle) * 32,
    y: emperorY + Math.sin(aimAngle) * 32,
    angle: aimAngle,
    radius: 76,
    color: '#FDE047',
    life: 0.22,
    maxLife: 0.22,
  });

  if (!state.active) {
    state.fx.push({
      kind: 'dmg',
      x: emperorX,
      y: emperorY - 46,
      vy: -36,
      text: '劍光！',
      color: '#FEF08A',
      life: 0.55,
      maxLife: 0.55,
    });
    return 0;
  }

  let hits = 0;
  for (const a of aliveAttackers) {
    const d = Math.hypot(a.x - emperorX, a.y - emperorY);
    if (d <= 128) {
      const dmg = Math.round(30 + Math.random() * 14);
      a.hp = Math.max(0, a.hp - dmg);
      a.hitFlashTimer = 0.16;
      hits++;
      state.fx.push({
        kind: 'dmg',
        x: a.x,
        y: a.y - 34,
        vy: -50,
        text: `-${dmg}`,
        color: '#FDE047',
        life: 0.7,
        maxLife: 0.7,
      });
      if (a.hp <= 0) {
        a.alive = false;
        state.log.unshift(`⚔️ 聖駕親手斬殺「${a.name}」！`);
      }
    }
  }
  return hits;
}

function chooseAttackWaypoint(x: number, y: number, tx: number, ty: number): { x: number; y: number } {
  // Route smoothly from garden through SE or SW archway when targeting upper wings
  const inGarden = y >= ppy(60.5);
  const targetUpper = ty < ppy(56.0);
  if (inGarden && targetUpper) {
    const useWest = x < ppx(50.0);
    return { x: ppx(useWest ? 36.5 : 65.2), y: ppy(54.0) };
  }
  const inUpper = y < ppy(56.0);
  const targetGarden = ty >= ppy(60.5);
  if (inUpper && targetGarden) {
    const useWest = x < ppx(50.0);
    return { x: ppx(useWest ? 36.5 : 65.2), y: ppy(63.0) };
  }
  return { x: tx, y: ty };
}

function moveUnitWithCollision(
  u: PalaceCombatUnit,
  targetX: number,
  targetY: number,
  dt: number,
  closedGates: Set<PalaceGateId>,
  state: PalaceCombatState
): PalaceGateId | null {
  const dx = targetX - u.x;
  const dy = targetY - u.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return null;
  const step = Math.min(dist, u.moveSpeed * dt);
  const nx = u.x + (dx / dist) * step;
  const ny = u.y + (dy / dist) * step;
  if (dx < -2) u.facing = -1;
  else if (dx > 2) u.facing = 1;

  // Check if a closed gate directly blocks the path so attackers can hack the gate!
  if (u.side === 'attacker' && closedGates.size > 0) {
    for (const gid of closedGates) {
      const g = PALACE_GATE_MAP[gid];
      if (nx >= g.x1 - 24 && nx <= g.x2 + 24 && ny >= g.y1 - 24 && ny <= g.y2 + 24) {
        return gid;
      }
    }
  }

  const cl = clampPalacePosition(nx, ny, u.x, u.y, closedGates, 6);
  u.x = cl.x;
  u.y = cl.y;
  // Also allow attacking adjacent closed gate if stuck right against it
  if (u.side === 'attacker' && cl.blockedBy && cl.blockedBy.includes('已關閉')) {
    for (const gid of closedGates) {
      const g = PALACE_GATE_MAP[gid];
      if (Math.hypot(u.x - g.cx, u.y - g.cy) < 155) {
        return gid;
      }
    }
  }
  void state;
  return null;
}

export function stepPalaceCombat(
  state: PalaceCombatState,
  dt: number,
  emperorX: number,
  emperorY: number
): void {
  // Update Emperor & FX timers even outside active drill
  state.emperorAtkCooldown = Math.max(0, state.emperorAtkCooldown - dt);
  state.emperorSwingTimer = Math.max(0, state.emperorSwingTimer - dt);
  state.emperorHitFlash = Math.max(0, state.emperorHitFlash - dt);

  for (const g of PALACE_GATES) {
    state.gates[g.id].hitFlashTimer = Math.max(0, state.gates[g.id].hitFlashTimer - dt);
  }

  state.fx = state.fx.filter((f) => {
    f.life -= dt;
    if (f.vy) f.y += f.vy * dt;
    return f.life > 0;
  });

  if (!state.active) return;

  state.elapsedSec += dt;
  const closedGates = getClosedGateIds(state);

  const aliveDefenders = state.units.filter((u) => u.side === 'defender' && u.alive);
  const aliveAttackers = state.units.filter((u) => u.side === 'attacker' && u.alive);

  for (const u of state.units) {
    if (!u.alive) continue;
    u.atkCooldown = Math.max(0, u.atkCooldown - dt);
    u.swingTimer = Math.max(0, u.swingTimer - dt);
    u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);

    if (u.side === 'defender') {
      // Find nearest attacker within intercept range (escort stays closer to Emperor unless attacker nearby!)
      let target: PalaceCombatUnit | null = null;
      let bestD = Infinity;
      const aggroRange = u.post === 'escort' ? 380 : u.kind === 'loyal_general' ? 680 : 340;
      for (const a of aliveAttackers) {
        const d = Math.hypot(a.x - u.x, a.y - u.y);
        if (d < aggroRange && d < bestD) {
          bestD = d;
          target = a;
        }
      }

      if (target) {
        if (bestD <= u.atkRange) {
          if (u.atkCooldown <= 0) {
            u.atkCooldown = u.atkInterval;
            u.swingTimer = 0.2;
            u.swingAngle = Math.atan2(target.y - u.y, target.x - u.x);
            const dmg = Math.max(4, Math.round(u.atk + (Math.random() - 0.5) * 6));
            target.hp = Math.max(0, target.hp - dmg);
            target.hitFlashTimer = 0.14;
            state.fx.push({
              kind: 'slash',
              x: target.x,
              y: target.y,
              angle: u.swingAngle,
              radius: 36,
              color: u.kind === 'loyal_general' ? '#38BDF8' : '#FDE68A',
              life: 0.18,
              maxLife: 0.18,
            });
            state.fx.push({
              kind: 'dmg',
              x: target.x,
              y: target.y - 26,
              vy: -38,
              text: `-${dmg}`,
              color: '#FEF08A',
              life: 0.55,
              maxLife: 0.55,
            });
            if (target.hp <= 0) {
              target.alive = false;
              state.log.unshift(`🛡️「${u.name}」擊倒了「${target.name}」！`);
            }
          }
        } else {
          const wp = chooseAttackWaypoint(u.x, u.y, target.x, target.y);
          moveUnitWithCollision(u, wp.x, wp.y, dt, closedGates, state);
        }
      } else if (u.post === 'escort') {
        const destX = emperorX + u.homeX;
        const destY = emperorY + u.homeY;
        if (Math.hypot(destX - u.x, destY - u.y) > 16) {
          moveUnitWithCollision(u, destX, destY, dt, closedGates, state);
        }
      } else if (Math.hypot(u.homeX - u.x, u.homeY - u.y) > 22) {
        moveUnitWithCollision(u, u.homeX, u.homeY, dt, closedGates, state);
      }
    } else {
      // Attacker AI: target nearest defender or Emperor (must break closed gates in the way!)
      let targetUnit: PalaceCombatUnit | null = null;
      let bestD = Math.hypot(emperorX - u.x, emperorY - u.y);
      let targetIsEmperor = true;
      for (const dUnit of aliveDefenders) {
        const d = Math.hypot(dUnit.x - u.x, dUnit.y - u.y);
        if (d < bestD - 20) {
          bestD = d;
          targetUnit = dUnit;
          targetIsEmperor = false;
        }
      }

      const tx = targetIsEmperor || !targetUnit ? emperorX : targetUnit.x;
      const ty = targetIsEmperor || !targetUnit ? emperorY : targetUnit.y;

      if (bestD <= u.atkRange) {
        if (u.atkCooldown <= 0) {
          u.atkCooldown = u.atkInterval;
          u.swingTimer = 0.22;
          u.swingAngle = Math.atan2(ty - u.y, tx - u.x);
          const dmg = Math.max(4, Math.round(u.atk + (Math.random() - 0.5) * 6));
          state.fx.push({
            kind: 'slash',
            x: tx,
            y: ty,
            angle: u.swingAngle,
            radius: 38,
            color: '#F87171',
            life: 0.2,
            maxLife: 0.2,
          });
          if (targetIsEmperor || !targetUnit) {
            state.emperorHp = Math.max(0, state.emperorHp - dmg);
            state.emperorHitFlash = 0.18;
            state.fx.push({
              kind: 'dmg',
              x: emperorX,
              y: emperorY - 40,
              vy: -42,
              text: `-${dmg}`,
              color: '#FCA5A5',
              life: 0.65,
              maxLife: 0.65,
            });
          } else {
            targetUnit.hp = Math.max(0, targetUnit.hp - dmg);
            targetUnit.hitFlashTimer = 0.14;
            state.fx.push({
              kind: 'dmg',
              x: targetUnit.x,
              y: targetUnit.y - 26,
              vy: -36,
              text: `-${dmg}`,
              color: '#FCA5A5',
              life: 0.55,
              maxLife: 0.55,
            });
            if (targetUnit.hp <= 0) {
              targetUnit.alive = false;
              state.log.unshift(`💔「${targetUnit.name}」於激戰中倒下（試演不影響存檔）。`);
            }
          }
        }
      } else {
        const wp = chooseAttackWaypoint(u.x, u.y, tx, ty);
        const blockingGateId = moveUnitWithCollision(u, wp.x, wp.y, dt, closedGates, state);
        if (blockingGateId && u.atkCooldown <= 0) {
          const gateState = state.gates[blockingGateId];
          const gateDef = PALACE_GATE_MAP[blockingGateId];
          u.atkCooldown = u.atkInterval;
          u.swingTimer = 0.22;
          u.swingAngle = Math.atan2(gateDef.cy - u.y, gateDef.cx - u.x);
          const gDmg = Math.round(u.atk * (u.isFormidable ? 1.8 : 1.15));
          gateState.hp = Math.max(0, gateState.hp - gDmg);
          gateState.hitFlashTimer = 0.18;
          state.fx.push({
            kind: 'dmg',
            x: gateDef.cx + (Math.random() - 0.5) * 32,
            y: gateDef.cy - 18,
            vy: -38,
            text: `門 -${gDmg}`,
            color: '#FDBA74',
            life: 0.6,
            maxLife: 0.6,
          });
          if (gateState.hp <= 0) {
            gateState.breached = true;
            gateState.closed = false;
            state.log.unshift(`🚪💥「${gateDef.name}」已被敵軍撞破！`);
          }
        }
      }
    }
  }

  // Victory / Defeat checks
  const remAttackers = state.units.filter((u) => u.side === 'attacker' && u.alive).length;
  const remDefenders = state.units.filter((u) => u.side === 'defender' && u.alive).length;
  const lostDefenders = state.units.filter((u) => u.side === 'defender' && !u.alive).length;
  if (remAttackers === 0) {
    const isReal = !state.isDrill && Boolean(state.rebellionId);
    const result: PalaceCombatResult = {
      outcome: 'victory',
      scenario: state.scenario,
      isDrill: state.isDrill,
      rebellionId: state.rebellionId,
      defendersAlive: remDefenders,
      defendersLost: lostDefenders,
      attackersDefeated: state.units.filter((u) => u.side === 'attacker').length,
      gatesBreached: Object.values(state.gates).filter((g) => g.breached).length,
      durationSec: state.elapsedSec,
      summary: isReal
        ? `真實平叛大捷！耗時 ${state.elapsedSec.toFixed(1)} 秒，守軍存活 ${remDefenders}、陣亡 ${lostDefenders}（${getPalaceRoomAt(emperorX, emperorY)?.name ?? '皇宮內廷'}）。結果已寫入主存檔，叛黨盡數收押！`
        : `平亂大勝！耗時 ${state.elapsedSec.toFixed(1)} 秒，守軍存活 ${remDefenders} 人（${getPalaceRoomAt(emperorX, emperorY)?.name ?? '皇宮內廷'}）。試演不影響主存檔。`,
    };
    state.active = false;
    state.lastResult = result;
    if (isReal) state.pendingSyncResult = result;
    state.log.unshift(`🎉 ${result.summary}`);
    state.scenario = 'none';
    state.rebellionId = null;
  } else if (state.emperorHp <= 0) {
    const isReal = !state.isDrill && Boolean(state.rebellionId);
    const result: PalaceCombatResult = {
      outcome: 'defeat',
      scenario: state.scenario,
      isDrill: state.isDrill,
      rebellionId: state.rebellionId,
      defendersAlive: remDefenders,
      defendersLost: lostDefenders,
      attackersDefeated: state.units.filter((u) => u.side === 'attacker' && !u.alive).length,
      gatesBreached: Object.values(state.gates).filter((g) => g.breached).length,
      durationSec: state.elapsedSec,
      summary: isReal
        ? `真實宮變失守！聖躬重傷退避（耗時 ${state.elapsedSec.toFixed(1)} 秒），叛軍劫掠國庫並仍盤踞宮外，請即調動勤王援軍與糧餉再戰！`
        : `試演失利：聖躬護盾耗盡（耗時 ${state.elapsedSec.toFixed(1)} 秒），建議關閉宮門並增派午門與朝堂護衛後再試。`,
    };
    state.active = false;
    state.lastResult = result;
    if (isReal) state.pendingSyncResult = result;
    state.log.unshift(`⚠️ ${result.summary}`);
    state.scenario = 'none';
    state.rebellionId = null;
  }
}

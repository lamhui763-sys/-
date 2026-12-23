export type Gender = 'male' | 'female';
export type PlayerRole = 'adult' | 'baby';
export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type SkillId = 'foraging' | 'mining' | 'crafting' | 'cooking';
export type SeasonId = 'breeze' | 'monsoon' | 'sunblaze' | 'frost';

export type EraId = 'primitive' | 'neolithic' | 'bronze' | 'feudal' | 'industrial' | 'modern';
export type ProfessionId = 'none' | 'farmer' | 'soldier' | 'craftsman' | 'scholar' | 'sailor';
export type ShipTier = 0 | 1 | 2 | 3;

export interface EnvironmentState {
  season: SeasonId;
  seasonProgress: number; // 0..1 progress within current season
  cycleCount: number;
}

export interface SkillProgress {
  level: number; // 1..5
  xp: number;
}

export type PlayerSkills = Record<SkillId, SkillProgress>;

export interface Inventory {
  wood: number;
  twigs: number;
  grass: number;
  stone: number;
  flint: number;
  iron: number;
  coal: number;
  gold: number;
  flowers: number;
  food: number;
  cookedFood: number;
  salve: number;
  water: number;
}

export interface CivilizationTreasury {
  wood: number;
  stone: number;
  iron: number;
  coal: number;
  gold: number;
  food: number;
  water: number;
}

export interface HistoryLogEntry {
  day: number;
  wins: number;
  battles: number;
  winRate: number; // 0..100
  territoryDays: number;
  treasury: number;
  consumption: number;
  slaves: number;
  population?: number;
  totalOutput?: number;
  foodProduction?: number;
  foodConsumption?: number;
  foodReserve?: number;
}

export type SlaveWorkflowId = 'gathering' | 'repair' | 'storage';
export type SlaveFocusResource = 'all' | 'food' | 'wood' | 'stone' | 'water' | 'iron';
export type SlaveLogStatus = 'harvest' | 'repair' | 'dispatch' | 'stall';

export interface SlaveLogGains {
  wood?: number;
  stone?: number;
  food?: number;
  water?: number;
  iron?: number;
  repair?: number;
  campfireFuel?: number;
  eraProgress?: number;
  knowledgePoints?: number;
}

export interface SlaveLogEntry {
  id: string;
  timestamp: number;
  day: number;
  workflow: SlaveWorkflowId;
  focusResource: SlaveFocusResource;
  slavesActive: number;
  status: SlaveLogStatus;
  actionText: string;
  gains: SlaveLogGains;
  stallReason?: string;
}

export interface CivilizationState {
  era: EraId;
  eraProgress: number; // accumulated historical labor/research points toward next era
  treasury: CivilizationTreasury;
  shipsBuilt: number;
  warsWon: number;
  battlesTotal: number;
  territoryDays: number;
  totalConsumption: number;
  overlordIslandId: string | null;
  overlordIslandName: string | null;
  lordId: string | null;
  lordName: string | null;
  historyLogs: HistoryLogEntry[];
  slaves: number;
  activeSlaveTask: SlaveWorkflowId;
  knowledgePoints: number;
  slaveTasksCompleted: number;
  seniorOverseers: number;
  aiFocusResource?: SlaveFocusResource;
  officerId: string | null;
  officerName: string | null;
  aiAdvisorNote: string;
  aiAdvisorRecommendedTask?: SlaveWorkflowId;
  aiAdvisorRecommendedCraft?: CraftAction | null;
  aiAdvisorUpdatedAt?: number;
  slaveLogs?: SlaveLogEntry[];
}

export interface OutpostIsland {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  y: number;
  rx: number;
  ry: number;
  guardStrength: number;
  ownerIslandId: string | null;
  ownerIslandName: string | null;
  tributeKind: 'iron' | 'coal' | 'gold' | 'wood';
  tributeAmount: number;
  claimedAt: number;
  loyalty: number; // 0..100
  taxRate: number; // 1.0 normal, 1.5 heavy tax
  isIndependent: boolean;
}

export interface Player {
  id: string;
  name: string;
  gender: Gender;
  role: PlayerRole;
  profession: ProfessionId;
  shipTier: ShipTier;
  isSailing: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  hunger: number; // 0-100
  sanity: number; // 0-100
  thirst: number; // 0-100
  energy: number; // 0-100
  inventory: Inventory;
  skills: PlayerSkills;
  spouseId: string | null;
  spouseName: string | null;
  parents: [string, string] | null;
  growth: number; // 0-100 for baby -> adult
  hasAxe: boolean;
  hasPickaxe: boolean;
  hasSpear: boolean;
  hasGoldenGear: boolean;
  hasTorch: boolean;
  torchFuel: number; // seconds remaining
  hasGarland: boolean;
  inDarknessSeconds: number;
  lastAttackAt: number;
  alive: boolean;
  daysSurvived: number;
  lastActiveAt: number;
  chatBubble?: string;
  chatBubbleUntil?: number;
}

export type BiomeId =
  | 'meadow'
  | 'savanna'
  | 'forest'
  | 'rocky'
  | 'marsh'
  | 'desert'
  | 'snow'
  | 'beach'
  | 'ocean';

export type ResourceKind =
  | 'tree'
  | 'coconut'
  | 'sapling'
  | 'grass_tuft'
  | 'berry'
  | 'flower'
  | 'carrot'
  | 'cactus'
  | 'flint_deposit'
  | 'mushroom'
  | 'reeds'
  | 'spring'
  | 'rock'
  | 'iron_vein'
  | 'coal_vein'
  | 'ice_glacier'
  | 'gold_vein'
  | 'fish';

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  amount: number;
  maxAmount: number;
  respawnAt: number;
}

export type EnemyKind = 'spider' | 'crab' | 'hound' | 'tallbird' | 'beefalo' | 'tentacle' | 'shadow';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  lastHitAt: number;
  respawnAt: number;
}

export interface IslandStructures {
  campfireLit: boolean;
  campfireFuel: number; // seconds remaining
  campfireX: number;
  campfireY: number;
  firePitBuilt: boolean;
  shelterLevel: number; // 0-3
  shelterProgress: number; // 0-100 toward next level
  shelterX: number;
  shelterY: number;
  crockPotBuilt: boolean;
  scienceBuilt: boolean;
  lighthouseBuilt: boolean;
  shipyardLevel: number; // 0-3
  waterCollectorLevel: number;
  fishTrapLevel: number;
  slaveCampBuilt: boolean;
  slaveCampX: number;
  slaveCampY: number;
}

export interface BabyCradle {
  id: string;
  parentAId: string;
  parentAName: string;
  parentBId: string;
  parentBName: string;
  createdAt: number;
}

export interface MarriageProposal {
  id: string;
  fromId: string;
  fromName: string;
  fromGender: Gender;
  toId: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderGender: Gender;
  senderRole: PlayerRole;
  text: string;
  kind: 'chat' | 'system' | 'wedding' | 'birth' | 'coop' | 'danger' | 'skill' | 'environment' | 'history' | 'war' | 'ai';
  timestamp: number;
}

export interface IslandSummary {
  id: string;
  name: string;
  population: number;
  joinRole: PlayerRole;
  day: number;
  season: SeasonId;
  era: EraId;
  defensePower: number;
  shipsBuilt: number;
  overlordIslandId: string | null;
  overlordIslandName: string | null;
  shelterLevel: number;
  campfireLit: boolean;
  waitingCradles: number;
}

export interface IslandState {
  id: string;
  name: string;
  day: number;
  dayTime: number; // 0..1 (0..0.56 = Day, 0.56..0.76 = Dusk, 0.76..1.0 = Night)
  environment: EnvironmentState;
  civilization: CivilizationState;
  outposts: OutpostIsland[];
  players: Record<string, Player>;
  resources: ResourceNode[];
  enemies: Enemy[];
  structures: IslandStructures;
  proposals: MarriageProposal[];
  babyCradles: BabyCradle[];
  messages: ChatMessage[];
}

export type CraftAction =
  | 'axe'
  | 'pickaxe'
  | 'spear'
  | 'golden_gear'
  | 'torch'
  | 'campfire'
  | 'fire_pit'
  | 'crock_pot'
  | 'cook_meal'
  | 'feast_meal'
  | 'healing_salve'
  | 'science_machine'
  | 'lighthouse'
  | 'shipyard'
  | 'garland'
  | 'shelter'
  | 'water_collector'
  | 'fish_trap'
  | 'slave_camp';

export type ClientWsMessage =
  | { type: 'join'; islandId: string; name: string; gender: Gender; playerId?: string; savedIsland?: IslandState }
  | { type: 'move'; x: number; y: number; vx: number; vy: number; facing: number }
  | { type: 'gather'; nodeId: string }
  | { type: 'attack'; enemyId?: string }
  | { type: 'craft'; action: CraftAction }
  | { type: 'consume'; item: 'food' | 'cooked' | 'salve' | 'water' | 'rest' }
  | { type: 'chat'; text: string }
  | { type: 'cooperate_share'; targetId: string; item: keyof Inventory; amount: number }
  | { type: 'cooperate_build'; targetId?: string }
  | { type: 'care_baby'; babyId: string }
  | { type: 'propose_marriage'; targetId: string }
  | { type: 'respond_marriage'; proposalId: string; accept: boolean }
  | { type: 'prepare_baby' }
  | { type: 'contribute_era'; item: keyof CivilizationTreasury; amount: number }
  | { type: 'advance_era' }
  | { type: 'select_profession'; profession: Exclude<ProfessionId, 'none'> }
  | { type: 'build_ship'; tier: 1 | 2 | 3 }
  | { type: 'toggle_sailing' }
  | { type: 'claim_outpost'; outpostId: string }
  | { type: 'set_outpost_tax'; outpostId: string; taxRate: number }
  | { type: 'declare_independence'; outpostId: string }
  | { type: 'suppress_colony'; outpostId: string }
  | { type: 'colony_counter_attack'; outpostId: string }
  | { type: 'expedition_island'; targetIslandId: string }
  | { type: 'buy_slave' }
  | { type: 'upgrade_slave' }
  | { type: 'set_slave_workflow'; workflow: SlaveWorkflowId }
  | { type: 'appoint_officer'; playerId: string }
  | { type: 'request_ai_advice' }
  | { type: 'respawn'; gender: Gender };

export type ServerWsMessage =
  | { type: 'init'; playerId: string; island: IslandState }
  | { type: 'player:joined'; player: Player; message?: ChatMessage }
  | { type: 'player:left'; playerId: string; message?: ChatMessage }
  | { type: 'player:moved'; playerId: string; x: number; y: number; vx: number; vy: number; facing: number }
  | { type: 'state:sync'; island: IslandState }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'proposal:received'; proposal: MarriageProposal }
  | { type: 'notice'; level: 'info' | 'success' | 'error'; text: string };

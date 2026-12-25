import test from 'node:test';
import assert from 'node:assert/strict';
import { fbm2, perlin2 } from './noise';
import {
  computeTalentBonuses,
  createInitialTalentMarket,
  ensureTalentMarket,
  generateTalentCandidates,
  MINISTRY_ORDER,
  processDailyTalentPayroll,
  TALENT_DEPARTMENTS,
  tryPayTalentCostFromTreasuryOrBag,
} from './talent';
import {
  COMMONER_HOUSING_TIERS,
  computeDailyFarmingReport,
  computeDailyGrainDemand,
  consultMemorialWithMinistries,
  createInitialFeudalState,
  createMemorialProposal,
  ensureFeudalState,
  evaluateMenxiaPolicy,
  executeMarketTrade,
  FORTRESS_TIERS,
  getDailyTaxEstimate,
  getFeudalGuideSteps,
  getHousingCapacity,
  getLedgerSummary,
  getRoadBonuses,
  getWorksBuildCostMultiplier,
  resolveMemorialDecision,
  respondToRebellion,
  runFeudalDailySettlement,
  scaleBuildCost,
} from './feudal';
import {
  buildCabinetBrief,
  computeRoyalGuardEscortCount,
  ensureGovernanceExtensions,
  ensureMinisterPsychology,
  generateMinisterDialogueReply,
  isInsideSafeCityZone,
  rollHarvestForDay,
  runSpyInvestigation,
  stepTradeCaravansAndBandits,
} from './governance';
import {
  buildConciseDeptDailySummaries,
  CANAL_TEMPLATES,
  computeCustomDeptBonuses,
  computeMilitarySummary,
  CUSTOM_DEPT_DUTIES,
  getCanalAggregateBonuses,
  getRealPopulationSummary,
  getTechBonuses,
  getTopographyAt,
  isCustomDepartmentUnlocked,
  MILITARY_UNIT_ORDER,
  MOUNTAIN_ZONES,
  parseGeneralDirective,
  resolveDepartmentRequestEffect,
  RIVER_PATHS,
  runRegentMemorialStep,
  simulateGeneralCampaign,
} from './systems';
import {
  analyzeIslandShortages,
  applySurvivalDecay,
  awardSkillXp,
  BIOME_DEFINITIONS,
  BUILD_COSTS,
  buildHistoryLogEntry,
  buildMultiplayerInviteUrls,
  buildSlaveLogEntry,
  canBuildShip,
  canCraftWithSkills,
  canMarry,
  canSelectProfession,
  canUpgradeSlaveToSeniorOverseer,
  checkBabyEligibility,
  checkEraAdvancement,
  CITY_TEMPLATES,
  clampToWalkableIsland,
  classifyAiProviderError,
  computeIslandDefensePower,
  computeIslandEconomyReport,
  computeNodeRespawnMs,
  computePlayerAttackDamage,
  computePlayerFleetPower,
  computeSlaveEfficiency,
  CRAFT_ITEM_GUIDE_LIST,
  CRAFT_ITEM_GUIDES,
  createInitialIslandState,
  createInitialSkills,
  createSpawnPlayer,
  EAST_LAGOON,
  ERA_DEFINITIONS,
  ERA_ORDER,
  extractJsonObject,
  FRONTIER_REGIONS,
  getBiomeAt,
  getDayPhase,
  getEnvironmentModifiers,
  getJoinRoleForPopulation,
  getNextSeason,
  getNextSeniorOverseerRequirement,
  getTerrainAt,
  hasInventoryCost,
  ISLAND_CENTER_X,
  ISLAND_CENTER_Y,
  ISLAND_RADIUS_X,
  ISLAND_RADIUS_Y,
  isFreshDefaultIsland,
  isNewPlayerEligibleForOfficer,
  LAND_BRIDGES,
  OUTPOST_TEMPLATES,
  resolveNavalExpedition,
  restoreIslandSnapshot,
  shouldRestoreIslandSnapshot,
  WEST_OASIS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './rules';
import {
  clampPalaceRoomPoint,
  getPalaceRoomBlocker,
  getPalaceRoomZoom,
  PALACE_3D_PILOT_IDS,
  PALACE_ROOM_SPEC_MAP,
  PALACE_ROOM_SPECS,
} from '../game/palaceLayout';

test('population join role rule: <= 30 joins as adult, > 30 joins as baby (BB)', () => {
  assert.equal(getJoinRoleForPopulation(0), 'adult');
  assert.equal(getJoinRoleForPopulation(1), 'adult');
  assert.equal(getJoinRoleForPopulation(10), 'adult');
  assert.equal(getJoinRoleForPopulation(29), 'adult');
  assert.equal(getJoinRoleForPopulation(30), 'adult');
  assert.equal(getJoinRoleForPopulation(31), 'baby');
  assert.equal(getJoinRoleForPopulation(45), 'baby');
});

test('marriage requires opposite genders, adults, alive, and unmarried', () => {
  const male = createSpawnPlayer({ id: 'p1', name: '阿明', gender: 'male', role: 'adult', spawnIndex: 0 });
  const female = createSpawnPlayer({ id: 'p2', name: '小美', gender: 'female', role: 'adult', spawnIndex: 1 });
  const male2 = createSpawnPlayer({ id: 'p3', name: '阿強', gender: 'male', role: 'adult', spawnIndex: 2 });
  const baby = createSpawnPlayer({ id: 'p4', name: '小寶', gender: 'female', role: 'baby', spawnIndex: 3 });

  assert.equal(canMarry(male, female).ok, true);
  assert.equal(canMarry(male, male2).ok, false);
  assert.equal(canMarry(male, baby).ok, false);
  assert.equal(canMarry(male, male).ok, false);

  const marriedMale = { ...male, spouseId: 'p2', spouseName: '小美' };
  assert.equal(canMarry(marriedMale, female).ok, false);
});

test('baby eligibility requires > 10 and <= 30 population, opposite-sex marriage, and material conditions', () => {
  const island = createInitialIslandState('main', '主島');
  const husband = createSpawnPlayer({ id: 'p1', name: '阿明', gender: 'male', role: 'adult', spawnIndex: 0 });
  const wife = createSpawnPlayer({ id: 'p2', name: '小美', gender: 'female', role: 'adult', spawnIndex: 1 });
  husband.spouseId = wife.id;
  husband.spouseName = wife.name;
  wife.spouseId = husband.id;
  wife.spouseName = husband.name;

  husband.inventory = { ...husband.inventory, wood: 15, food: 10, water: 10 };
  wife.inventory = { ...wife.inventory, wood: 10, food: 10, water: 10 };
  island.structures.shelterLevel = 1;
  island.structures.campfireLit = true;

  const at10 = checkBabyEligibility(husband, wife, 10, island.structures);
  assert.equal(at10.ok, false);
  assert.equal(at10.checks.populationInRange, false);

  const at11 = checkBabyEligibility(husband, wife, 11, island.structures);
  assert.equal(at11.ok, true);

  const at30 = checkBabyEligibility(husband, wife, 30, island.structures);
  assert.equal(at30.ok, true);

  const at31 = checkBabyEligibility(husband, wife, 31, island.structures);
  assert.equal(at31.ok, false);
  assert.equal(at31.checks.populationInRange, false);

  const noShelter = checkBabyEligibility(husband, wife, 15, {
    ...island.structures,
    shelterLevel: 0,
  });
  assert.equal(noShelter.ok, false);
  assert.equal(noShelter.checks.hasShelter, false);
});

test('Perlin noise generator is deterministic, bounded, and produces 9 biomes including snow, desert, and marsh', () => {
  assert.equal(WORLD_WIDTH, 12800);
  assert.equal(WORLD_HEIGHT, 9200);
  assert.equal(perlin2(1.23, 4.56, 101), perlin2(1.23, 4.56, 101));
  const f1 = fbm2(2.5, -1.7, 202, 3);
  assert.ok(f1 >= -1 && f1 <= 1);

  assert.equal(getTerrainAt(ISLAND_CENTER_X, ISLAND_CENTER_Y), 'grass');
  assert.equal(getTerrainAt(EAST_LAGOON.x, EAST_LAGOON.y), 'lagoon');
  assert.equal(getTerrainAt(WEST_OASIS.x, WEST_OASIS.y), 'lagoon');
  assert.equal(getTerrainAt(0, 0), 'deep_sea');
  assert.equal(getBiomeAt(ISLAND_CENTER_X, ISLAND_CENTER_Y), 'meadow');
  assert.equal(getBiomeAt(0, 0), 'ocean');

  // Sweep the archipelago grid to verify Perlin climate fields + outposts generate all 9 biomes
  const observedBiomes = new Set<string>();
  for (let x = 200; x <= WORLD_WIDTH - 200; x += 220) {
    for (let y = 200; y <= WORLD_HEIGHT - 200; y += 200) {
      observedBiomes.add(getBiomeAt(x, y));
    }
  }
  for (const id of ['meadow', 'forest', 'savanna', 'rocky', 'marsh', 'desert', 'snow', 'beach', 'ocean'] as const) {
    assert.ok(observedBiomes.has(id), `expected Perlin world to contain biome: ${id}`);
    assert.ok(BIOME_DEFINITIONS[id].name.length > 0);
  }

  // Verify the 3 uninhabited outpost islands are walkable islands outside main continent
  assert.equal(OUTPOST_TEMPLATES.length, 3);
  for (const op of OUTPOST_TEMPLATES) {
    assert.equal(getBiomeAt(op.x, op.y), op.biome);
    const landed = clampToWalkableIsland(op.x, op.y, false);
    assert.equal(landed.x, op.x);
    assert.equal(landed.y, op.y);
  }

  const island = createInitialIslandState('big', '大島');
  assert.ok(island.resources.length >= 240);

  const resourceKinds = new Set(island.resources.map((r) => r.kind));
  for (const kind of [
    'tree',
    'coconut',
    'sapling',
    'grass_tuft',
    'flower',
    'berry',
    'carrot',
    'mushroom',
    'reeds',
    'cactus',
    'spring',
    'flint_deposit',
    'rock',
    'iron_vein',
    'coal_vein',
    'gold_vein',
    'ice_glacier',
    'fish',
  ] as const) {
    assert.ok(resourceKinds.has(kind), `missing resource kind: ${kind}`);
  }

  const enemyKinds = new Set(island.enemies.map((e) => e.kind));
  for (const kind of ['spider', 'crab', 'beefalo', 'tallbird', 'tentacle', 'hound'] as const) {
    assert.ok(enemyKinds.has(kind), `missing enemy kind: ${kind}`);
  }

  const clamped = clampToWalkableIsland(0, 0, false);
  assert.ok(clamped.x > 400 && clamped.x < ISLAND_CENTER_X);
  assert.ok(clamped.y > 250 && clamped.y < ISLAND_CENTER_Y);

  // When sailing on a ship, player can traverse deep sea across the entire archipelago
  const oceanPos = clampToWalkableIsland(180, 180, true);
  assert.equal(oceanPos.x, 180);
  assert.equal(oceanPos.y, 180);
});

test('gentle hunger/thirst decay, torch light protection, and Charlie night threat', () => {
  assert.equal(getDayPhase(0.2), 'day');
  assert.equal(getDayPhase(0.65), 'dusk');
  assert.equal(getDayPhase(0.85), 'night');

  const p = createSpawnPlayer({ id: 'p1', name: '阿明', gender: 'male', role: 'adult', spawnIndex: 0 });
  const day60s = applySurvivalDecay(p, 60, 'day', false, false);
  assert.equal(day60s.alive, true);
  // 60 seconds without eating drains less than 6 hunger points (gentle focus on skills)
  assert.ok(p.hunger - day60s.hunger < 6);

  const dark6s = applySurvivalDecay({ ...p, inDarknessSeconds: 6 }, 1, 'night', false, false);
  assert.ok(dark6s.sanity < p.sanity);
  assert.ok(dark6s.hp < p.hp);

  const torchPlayer = { ...p, hasTorch: true, torchFuel: 40 };
  const litNight = applySurvivalDecay(torchPlayer, 4, 'night', false, false);
  assert.equal(litNight.inDarknessSeconds, 0);
  assert.ok(litNight.hp >= 99);
});

test('Skill XP progression unlocks higher-tier crafting & combat mastery', () => {
  let skills = createInitialSkills();
  const p = createSpawnPlayer({ id: 'p1', name: '阿明', gender: 'male', role: 'adult', spawnIndex: 0 });
  assert.equal(hasInventoryCost(p.inventory, BUILD_COSTS.axe), true);
  assert.equal(hasInventoryCost(p.inventory, BUILD_COSTS.torch), true);

  // At Lv.1, basic tools are unlocked while higher-tier actions are locked
  assert.equal(canCraftWithSkills(skills, 'campfire').ok, true);
  assert.equal(canCraftWithSkills(skills, 'axe').ok, true);
  assert.equal(canCraftWithSkills(skills, 'spear').ok, false);
  assert.equal(canCraftWithSkills(skills, 'science_machine').ok, false);
  assert.equal(canCraftWithSkills(skills, 'lighthouse').ok, false);
  assert.equal(canCraftWithSkills(skills, 'feast_meal').ok, false);

  // Level up Mining to Lv.3 -> unlocks spear, fire_pit, and golden_gear
  const m1 = awardSkillXp(skills, 'mining', 95);
  assert.equal(m1.leveledUp, true);
  assert.equal(m1.newLevel, 3);
  skills = m1.skills;
  assert.equal(canCraftWithSkills(skills, 'spear').ok, true);
  assert.equal(canCraftWithSkills(skills, 'fire_pit').ok, true);
  assert.equal(canCraftWithSkills(skills, 'golden_gear').ok, true);

  // Level up Crafting to Lv.4 -> unlocks water_collector, science_machine, lighthouse
  const c1 = awardSkillXp(skills, 'crafting', 165);
  assert.equal(c1.newLevel, 4);
  skills = c1.skills;
  assert.equal(canCraftWithSkills(skills, 'science_machine').ok, true);
  assert.equal(canCraftWithSkills(skills, 'lighthouse').ok, true);

  // Golden gear + Lv.5 mining damage scaling
  assert.equal(computePlayerAttackDamage(p), 12);
  assert.equal(computePlayerAttackDamage({ ...p, hasSpear: true }), 34);
  assert.equal(computePlayerAttackDamage({ ...p, hasGoldenGear: true }), 50);
  const mMax = awardSkillXp(skills, 'mining', 200).skills;
  assert.equal(computePlayerAttackDamage({ ...p, hasGoldenGear: true, skills: mMax }), 65);
});

test('periodic island environment shifts resource respawn rates and player skill effects', () => {
  const island = createInitialIslandState('env', '氣候島');
  assert.equal(island.environment.season, 'breeze');

  // Season cycle order
  assert.equal(getNextSeason('breeze'), 'monsoon');
  assert.equal(getNextSeason('monsoon'), 'sunblaze');
  assert.equal(getNextSeason('sunblaze'), 'frost');
  assert.equal(getNextSeason('frost'), 'breeze');

  // Resource respawn speed responds to environment
  const baseMs = 20000;
  const breezeTree = computeNodeRespawnMs(baseMs, 'breeze', 'tree');
  const monsoonTree = computeNodeRespawnMs(baseMs, 'monsoon', 'tree');
  const frostTree = computeNodeRespawnMs(baseMs, 'frost', 'tree');
  const sunblazeRock = computeNodeRespawnMs(baseMs, 'sunblaze', 'rock');
  assert.equal(breezeTree, 20000);
  assert.ok(monsoonTree < breezeTree); // 1.6x faster regrowth in monsoon
  assert.ok(frostTree > breezeTree); // 0.7x slower regrowth in frost
  assert.ok(sunblazeRock < breezeTree); // 1.6x faster mineral respawn in sunblaze

  // Combined season + day/night skill modifiers
  const monsoonDay = getEnvironmentModifiers('monsoon', 'day');
  assert.equal(monsoonDay.foragingBonusYield, 1);
  assert.ok(monsoonDay.skillXpMultipliers.foraging > 1.5); // 1.35 * 1.15

  const frostNight = getEnvironmentModifiers('frost', 'night');
  assert.ok(frostNight.cookingHealMultiplier > 1.2);
  assert.ok(frostNight.skillXpMultipliers.crafting > 1.5); // 1.3 * 1.2

  // Combat damage scales up in sunblaze
  const p = createSpawnPlayer({ id: 'p1', name: '阿明', gender: 'male', role: 'adult', spawnIndex: 0 });
  const spearPlayer = { ...p, hasSpear: true };
  assert.ok(computePlayerAttackDamage(spearPlayer, 'sunblaze') > computePlayerAttackDamage(spearPlayer, 'breeze'));
});

test('craft & building function guide covers every building, tool, and survival recipe', () => {
  const actions = Object.keys(BUILD_COSTS) as Array<keyof typeof BUILD_COSTS>;
  assert.equal(CRAFT_ITEM_GUIDE_LIST.length, actions.length);
  for (const action of actions) {
    const guide = CRAFT_ITEM_GUIDES[action];
    assert.ok(guide, `missing guide for ${action}`);
    assert.ok(guide.name.length > 0);
    assert.ok(guide.summary.length > 10);
    assert.ok(guide.costLabel.length > 0);
  }
  assert.ok(CRAFT_ITEM_GUIDES.water_collector.summary.includes('淡水'));
  assert.ok(CRAFT_ITEM_GUIDES.shelter.summary.includes('木屋') || CRAFT_ITEM_GUIDES.shelter.summary.includes('遮蔽所'));
});

test('human history progression from primitive to modern era, feudal professions, shipbuilding, and naval conquest', () => {
  assert.deepEqual(ERA_ORDER, ['primitive', 'neolithic', 'bronze', 'feudal', 'industrial', 'modern']);
  const island = createInitialIslandState('civ', '文明島');
  assert.equal(island.civilization.era, 'primitive');

  // Cannot advance from primitive without meeting shelter, campfire, treasury, and progress
  const initialCheck = checkEraAdvancement(island);
  assert.equal(initialCheck.canAdvance, false);
  assert.equal(initialCheck.nextEra, 'neolithic');

  // Satisfy primitive -> neolithic conditions
  island.structures.shelterLevel = 1;
  island.structures.campfireLit = true;
  island.civilization.eraProgress = ERA_DEFINITIONS.primitive.requiredProgress;
  island.civilization.treasury = { ...island.civilization.treasury, wood: 14, stone: 8, food: 8, water: 6 };
  const readyNeolithic = checkEraAdvancement(island);
  assert.equal(readyNeolithic.canAdvance, true);

  // Feudal professions stay locked in primitive/neolithic/bronze, unlock in feudal+
  assert.equal(canSelectProfession('primitive', 'adult').ok, false);
  assert.equal(canSelectProfession('bronze', 'adult').ok, false);
  assert.equal(canSelectProfession('feudal', 'baby').ok, false);
  assert.equal(canSelectProfession('feudal', 'adult').ok, true);

  // Shipbuilding requires era & shipyard level
  assert.equal(canBuildShip('bronze', 1, 0, 1).ok, false);
  assert.equal(canBuildShip('feudal', 0, 0, 1).ok, false);
  assert.equal(canBuildShip('feudal', 1, 0, 1).ok, true);
  assert.equal(canBuildShip('feudal', 2, 1, 2).ok, false);
  assert.equal(canBuildShip('industrial', 2, 1, 2).ok, true);

  // Naval fleet power vs outpost / island defense power
  const soldierCaptain = createSpawnPlayer({ id: 'cap', name: '艦長', gender: 'male', role: 'adult', spawnIndex: 0 });
  soldierCaptain.profession = 'soldier';
  soldierCaptain.shipTier = 2;
  soldierCaptain.hasGoldenGear = true;
  const fleetPower = computePlayerFleetPower(soldierCaptain, 'industrial');
  assert.ok(fleetPower > 130);

  const outpostBattle = resolveNavalExpedition(fleetPower, OUTPOST_TEMPLATES[0].guardStrength);
  assert.equal(outpostBattle.victory, true);

  const defenderIsland = createInitialIslandState('rival', '敵島');
  defenderIsland.players.d1 = createSpawnPlayer({ id: 'd1', name: '守軍', gender: 'male', role: 'adult', spawnIndex: 0 });
  const rivalDefense = computeIslandDefensePower(defenderIsland);
  assert.ok(fleetPower > rivalDefense);
  assert.equal(resolveNavalExpedition(fleetPower, rivalDefense).victory, true);
});

test('slave workflow efficiency, shortage analyzer, officer eligibility, and history log snapshot', () => {
  const island = createInitialIslandState('slave-test', '測試島');
  island.civilization.lordId = 'lord-1';
  island.civilization.lordName = '島主威爾遜';
  island.civilization.slaves = 2;

  const baseEff = computeSlaveEfficiency(2, 'gathering', 'breeze', false);
  const officerEff = computeSlaveEfficiency(2, 'gathering', 'breeze', true);
  assert.ok(officerEff.woodPerCycle > baseEff.woodPerCycle);
  assert.equal(officerEff.officerMultiplier, 1.25);

  const repairEff = computeSlaveEfficiency(2, 'repair', 'breeze', true);
  assert.ok(repairEff.repairPerCycle > 0);
  assert.ok(repairEff.campfireFuelPerCycle > 0);

  const storageEff = computeSlaveEfficiency(2, 'storage', 'monsoon', false);
  assert.ok(storageEff.foodPerCycle > 0);
  assert.ok(storageEff.waterPerCycle > 0);

  // Initial island has slaveCampBuilt === false and recommends building slave_camp first
  assert.equal(island.structures.slaveCampBuilt, false);
  const analysisUnbuilt = analyzeIslandShortages(island);
  assert.equal(analysisUnbuilt.recommendedWorkflow, 'repair');
  assert.equal(analysisUnbuilt.recommendedCraft, 'slave_camp');
  assert.ok(analysisUnbuilt.shortages.length > 0);

  // Once slaveCampBuilt is built, shortage analyzer recommends shelter next when shelter Lv0
  island.structures.slaveCampBuilt = true;
  const analysisRepair = analyzeIslandShortages(island);
  assert.equal(analysisRepair.recommendedWorkflow, 'repair');
  assert.equal(analysisRepair.recommendedCraft, 'shelter');

  // When shelter >= 2 and campfire lit, shortage of food/water triggers storage recommendation
  island.structures.shelterLevel = 2;
  island.structures.campfireLit = true;
  island.civilization.treasury.wood = 20;
  island.civilization.treasury.stone = 20;
  island.civilization.treasury.iron = 20;
  island.civilization.treasury.coal = 20;
  island.civilization.treasury.gold = 20;
  island.civilization.treasury.food = 0;
  const analysisStorage = analyzeIslandShortages(island);
  assert.equal(analysisStorage.recommendedWorkflow, 'storage');

  // Only new players (daysSurvived <= 2, not lord) can be appointed officer
  const lord = createSpawnPlayer({ id: 'lord-1', name: '島主', gender: 'male', role: 'adult', spawnIndex: 0 });
  const newbie = createSpawnPlayer({ id: 'new-1', name: '新人', gender: 'female', role: 'adult', spawnIndex: 1 });
  const veteran = createSpawnPlayer({ id: 'vet-1', name: '老手', gender: 'male', role: 'adult', spawnIndex: 2 });
  veteran.daysSurvived = 5;

  assert.equal(isNewPlayerEligibleForOfficer(lord, island.civilization).ok, false);
  assert.equal(isNewPlayerEligibleForOfficer(newbie, island.civilization).ok, true);
  assert.equal(isNewPlayerEligibleForOfficer(veteran, island.civilization).ok, false);

  // History log builder computes winRate & sums
  island.civilization.warsWon = 3;
  island.civilization.battlesTotal = 4;
  island.civilization.territoryDays = 7;
  island.civilization.totalConsumption = 42;
  const log = buildHistoryLogEntry(island);
  assert.equal(log.winRate, 75);
  assert.equal(log.territoryDays, 7);
  assert.equal(log.consumption, 42);
  assert.equal(log.slaves, 2);
});

test('senior overseer slave upgrade requirements and focus resource efficiency scaling', () => {
  const req0 = getNextSeniorOverseerRequirement(0);
  assert.equal(req0.requiredTasks, 3);
  assert.equal(req0.requiredKnowledge, 10);

  const req1 = getNextSeniorOverseerRequirement(1);
  assert.equal(req1.requiredTasks, 6);
  assert.equal(req1.requiredKnowledge, 20);

  // Not enough slaves / tasks / knowledge
  assert.equal(
    canUpgradeSlaveToSeniorOverseer({
      slaves: 0,
      seniorOverseers: 0,
      slaveTasksCompleted: 5,
      knowledgePoints: 20,
    }).ok,
    false
  );
  assert.equal(
    canUpgradeSlaveToSeniorOverseer({
      slaves: 2,
      seniorOverseers: 0,
      slaveTasksCompleted: 2,
      knowledgePoints: 20,
    }).ok,
    false
  );
  assert.equal(
    canUpgradeSlaveToSeniorOverseer({
      slaves: 2,
      seniorOverseers: 0,
      slaveTasksCompleted: 3,
      knowledgePoints: 9,
    }).ok,
    false
  );

  // Eligible once tasks >= 3, knowledge >= 10, and slaves > seniorOverseers
  assert.equal(
    canUpgradeSlaveToSeniorOverseer({
      slaves: 2,
      seniorOverseers: 0,
      slaveTasksCompleted: 3,
      knowledgePoints: 10,
    }).ok,
    true
  );

  // All slaves already promoted -> blocked
  assert.equal(
    canUpgradeSlaveToSeniorOverseer({
      slaves: 1,
      seniorOverseers: 1,
      slaveTasksCompleted: 10,
      knowledgePoints: 30,
    }).ok,
    false
  );

  // Senior overseer increases managedBaseSlaves and efficiency; focusResource: 'food' boosts food output
  const baseEff = computeSlaveEfficiency(3, 'gathering', 'breeze', false, 0, 'all');
  const seniorEff = computeSlaveEfficiency(3, 'gathering', 'breeze', false, 1, 'food');
  assert.equal(seniorEff.seniorCapacity, 4);
  assert.equal(seniorEff.managedBaseSlaves, 2);
  assert.ok(seniorEff.efficiencyScore > baseEff.efficiencyScore);
  assert.ok(seniorEff.foodPerCycle > baseEff.foodPerCycle);
  assert.ok(seniorEff.headline.includes('專注採果'));
});

test('island economy report computes total output vs population demand and detects food crisis', () => {
  const island = createInitialIslandState('econ-test', '經濟測試島');
  // High population + frost season + no slaves/traps + low food reserve -> food crisis
  for (let i = 1; i <= 5; i++) {
    const p = createSpawnPlayer({ id: `p${i}`, name: `人${i}`, gender: 'male', role: 'adult', spawnIndex: i });
    p.inventory.food = 0;
    p.inventory.cookedFood = 0;
    island.players[p.id] = p;
  }
  island.environment.season = 'frost';
  island.civilization.treasury.food = 2;

  const crisisReport = computeIslandEconomyReport(island);
  assert.equal(crisisReport.population, 5);
  assert.ok(crisisReport.dailyFoodDemand > crisisReport.dailyFoodOutput);
  assert.ok(crisisReport.netFoodBalance < 0);
  assert.equal(crisisReport.crisisLevel, 'critical');
  assert.ok(crisisReport.daysUntilFamine !== null && crisisReport.daysUntilFamine <= 3);
  assert.ok(crisisReport.trendSeries.length >= 6);
  assert.equal(crisisReport.trendSeries.filter((pt) => pt.isForecast).length, 5);

  // Add slaves focusing on food + fish traps + farmer + 60 reserve -> healthy surplus
  island.civilization.slaves = 3;
  island.civilization.aiFocusResource = 'food';
  island.structures.fishTrapLevel = 2;
  island.civilization.treasury.food = 60;
  island.players.p1.profession = 'farmer';

  const safeReport = computeIslandEconomyReport(island);
  assert.ok(safeReport.dailyFoodOutput >= safeReport.dailyFoodDemand);
  assert.ok(safeReport.dailyTotalOutput > safeReport.dailyTotalDemand);
  assert.equal(safeReport.crisisLevel, 'safe');
  assert.equal(safeReport.daysUntilFamine, null);
});

test('multiplayer invite URL converts private ais-dev- preview host to public ais-pre- shared host', () => {
  const res = buildMultiplayerInviteUrls(
    'https://ais-dev-abc123.asia-east1.run.app/some/subpath?autostart=1&island=main',
    'tribe-7'
  );
  assert.equal(res.isDevPreviewHost, true);
  assert.equal(res.sharedUrl, 'https://ais-pre-abc123.asia-east1.run.app/?island=tribe-7');
  assert.equal(res.localUrl, 'https://ais-dev-abc123.asia-east1.run.app/?island=tribe-7');

  const alreadyShared = buildMultiplayerInviteUrls('https://ais-pre-abc123.asia-east1.run.app/?island=main', 'main');
  assert.equal(alreadyShared.isDevPreviewHost, false);
  assert.equal(alreadyShared.sharedUrl, 'https://ais-pre-abc123.asia-east1.run.app/?island=main');
});

test('island snapshot restoration validates state and preserves progress across reconnect', () => {
  const fresh = createInitialIslandState('main', '永恆群島');
  assert.equal(isFreshDefaultIsland(fresh), true);

  fresh.day = 4;
  fresh.structures.campfireLit = true;
  fresh.civilization.slaves = 2;
  const p = createSpawnPlayer({ id: 'p-saved', name: '魯賓遜', gender: 'male', role: 'adult', spawnIndex: 0 });
  p.inventory.gold = 9;
  fresh.players[p.id] = p;
  assert.equal(isFreshDefaultIsland(fresh), false);

  const restored = restoreIslandSnapshot('main', JSON.parse(JSON.stringify(fresh)));
  assert.ok(restored);
  assert.equal(restored.day, 4);
  assert.equal(restored.structures.campfireLit, true);
  assert.equal(restored.civilization.slaves, 2);
  assert.equal(restored.players['p-saved']?.inventory.gold, 9);
  assert.equal(restoreIslandSnapshot('main', { invalid: true }), null);
});

test('AI provider error classifier reports Mistral 402 billing issue alongside Gemini 429', () => {
  const err = classifyAiProviderError(
    'Mistral API error (402): {"type":"billing_no_api_budget_configured"}',
    '429 RESOURCE_EXHAUSTED'
  );
  assert.equal(err.status, 402);
  assert.ok(err.message.includes('Mistral'));
  assert.ok(err.message.includes('402'));
  assert.ok(err.message.includes('Gemini'));
});

test('slave log builder records resource gains and detects stall anomalies', () => {
  const island = createInitialIslandState('log-test', '日誌測試島');
  island.structures.slaveCampBuilt = true;
  island.civilization.slaves = 2;
  island.civilization.activeSlaveTask = 'gathering';

  const gatherEff = computeSlaveEfficiency(2, 'gathering', 'breeze', true, 0, 'all');
  const harvestLog = buildSlaveLogEntry(island, gatherEff);
  assert.equal(harvestLog.status, 'harvest');
  assert.ok((harvestLog.gains.wood ?? 0) > 0);
  assert.ok((harvestLog.gains.stone ?? 0) > 0);
  assert.equal(harvestLog.stallReason, undefined);

  // Repair workflow while shelter is Lv3 and lighthouse built -> stall anomaly
  island.structures.shelterLevel = 3;
  island.structures.lighthouseBuilt = true;
  island.civilization.activeSlaveTask = 'repair';
  const repairEff = computeSlaveEfficiency(2, 'repair', 'breeze', true, 0, 'all');
  const stallLog = buildSlaveLogEntry(island, repairEff);
  assert.equal(stallLog.status, 'stall');
  assert.ok(stallLog.stallReason && stallLog.stallReason.includes('空轉'));
  assert.equal(stallLog.gains.wood, undefined);
});

test('shouldRestoreIslandSnapshot restores richer client progress when server room is empty', () => {
  const serverIsland = createInitialIslandState('main', '永恆群島');
  serverIsland.dayTime = 0.25; // drifted slightly, still day 1 empty room
  const candidate = createInitialIslandState('main', '永恆群島');
  candidate.day = 3;
  candidate.civilization.slaves = 2;
  assert.equal(shouldRestoreIslandSnapshot(serverIsland, candidate), true);

  // Even when server has an offline player record, restore strictly richer client progress if nobody is online
  const p = createSpawnPlayer({ id: 'p-1', name: '威爾遜', gender: 'male', role: 'adult', spawnIndex: 0 });
  serverIsland.players[p.id] = p;
  assert.equal(shouldRestoreIslandSnapshot(serverIsland, candidate, 0), true);
  // Never overwrite an active room with connected players
  assert.equal(shouldRestoreIslandSnapshot(serverIsland, candidate, 1), false);
});

test('extractJsonObject strips markdown fences and OpenRouter errors classify cleanly', () => {
  const fenced = '好的，以下是診斷：\n```json\n{"advice":"優先伐木","recommendedWorkflow":"gathering"}\n```';
  const extracted = JSON.parse(extractJsonObject(fenced));
  assert.equal(extracted.advice, '優先伐木');
  assert.equal(extracted.recommendedWorkflow, 'gathering');

  const orErr = classifyAiProviderError(null, '429 RESOURCE_EXHAUSTED', 'OpenRouter API error (429): rate limit');
  assert.equal(orErr.status, 429);
  assert.ok(orErr.message.includes('OpenRouter'));

  const timeoutErr = classifyAiProviderError(null, null, 'The operation was aborted due to timeout');
  assert.equal(timeoutErr.status, 504);
  assert.ok(timeoutErr.message.includes('逾時'));
});

test('talent market generates candidates, supports dual-currency hiring, stacks real bonuses, and never auto-fires on unpaid payroll', () => {
  const candidates = generateTalentCandidates(11, 0, 'feudal', 6);
  assert.equal(candidates.length, 6);
  const depts = new Set(candidates.map((c) => c.department));
  assert.equal(depts.size, 6);

  const island = createInitialIslandState('talent_test', '人才測試島');
  island.day = 11;
  island.civilization.era = 'feudal';
  island.civilization.slaves = 10;
  island.civilization.treasury = { wood: 500, stone: 300, iron: 200, coal: 0, gold: 0, food: 600, water: 200 };

  // Dual-currency fallback: 0 gold, pays cleanly with food+wood
  const paidSupplies = tryPayTalentCostFromTreasuryOrBag(island.civilization.treasury, null, {
    gold: 3,
    food: 120,
    wood: 80,
  });
  assert.equal(paidSupplies.ok, true);
  assert.equal(paidSupplies.paidMode, 'supplies');
  assert.equal(island.civilization.treasury.food, 480);
  assert.equal(island.civilization.treasury.wood, 420);

  // Director bonuses stack cleanly on top of officer + overseer bonuses
  const market = createInitialTalentMarket(11, 'feudal');
  const agriDir = {
    ...candidates[0],
    id: 'tal-agri-1',
    department: 'agriculture' as const,
    stars: 4 as const,
    rank: 'clerk' as const,
    loyalty: 85,
    sick: false,
    bonusPct: 40,
    dailySalaryGold: 2,
    dailySalaryFood: 40,
    assignedDepartment: 'agriculture' as const,
  };
  const milDir = {
    ...candidates[1],
    id: 'tal-mil-1',
    department: 'military' as const,
    stars: 3 as const,
    rank: 'clerk' as const,
    loyalty: 85,
    sick: false,
    bonusPct: 30,
    dailySalaryGold: 1,
    dailySalaryFood: 25,
    assignedDepartment: 'military' as const,
  };
  market.hired = [agriDir, milDir];
  market.directors = { agriculture: agriDir.id, military: milDir.id };
  island.civilization.talentMarket = market;

  const baseDefense = computeIslandDefensePower({
    ...island,
    civilization: { ...island.civilization, talentMarket: undefined },
  });
  const boostedDefense = computeIslandDefensePower(island);
  assert.ok(boostedDefense > baseDefense);

  const bonuses = computeTalentBonuses(market);
  assert.equal(bonuses.agriculturePct, 40);
  assert.equal(bonuses.militaryPct, 30);

  const effBase = computeSlaveEfficiency(10, 'storage', 'breeze', true, 1, 'all');
  const effBoosted = computeSlaveEfficiency(10, 'storage', 'breeze', true, 1, 'all', bonuses);
  assert.ok(effBoosted.foodPerCycle > effBase.foodPerCycle);
  assert.ok(effBoosted.talentBonusNote?.includes('農業+40%'));

  // Non-destructive payroll: broke treasury warns & increments unpaidDays WITHOUT firing anyone
  const emptyTreasury = { wood: 0, stone: 0, iron: 0, coal: 0, gold: 0, food: 0, water: 0 };
  const payroll = processDailyTalentPayroll(market, emptyTreasury, null, 12);
  assert.equal(payroll.unpaidNames.length, 2);
  assert.ok(payroll.warning?.includes('不會自動解僱'));
  assert.equal(market.hired.length, 2);
  assert.equal(market.hired[0].unpaidDays, 1);

  // ensureTalentMarket migrates older saves safely without touching existing fields
  const legacyIsland = { day: 11, civilization: { ...island.civilization, talentMarket: undefined } };
  const migrated = ensureTalentMarket(legacyIsland);
  assert.equal(migrated.candidates.length, 8);
  assert.equal(legacyIsland.civilization.slaves, 10);
});

test('feudal dynamic market floats prices on sell/buy and logs to central ledger', () => {
  const feudal = createInitialFeudalState(13);
  const treasury = { wood: 1000, stone: 300, iron: 500, coal: 0, gold: 5, food: 1000, water: 1000 };
  const initialWoodPrice = feudal.market.wood.price;

  const sellRes = executeMarketTrade(feudal, treasury, 'wood', 'sell', 200, 13, 0);
  assert.equal(sellRes.ok, true);
  assert.ok(sellRes.goldDelta > 0);
  assert.ok(feudal.market.wood.price < initialWoodPrice);
  assert.equal(treasury.wood, 800);

  const afterSellPrice = feudal.market.wood.price;
  const buyRes = executeMarketTrade(feudal, treasury, 'wood', 'buy', 100, 13, 0);
  assert.equal(buyRes.ok, true);
  assert.ok(feudal.market.wood.price > afterSellPrice);
  assert.equal(feudal.ledger.length, 2);
  const summary = getLedgerSummary(feudal, 13, 1);
  assert.ok(summary.incomeGold > 0);
  assert.ok(summary.expenseGold > 0);
});

test('feudal housing capacity, road bonuses, and wall/army defense scaling', () => {
  const island = createInitialIslandState('feudal-test', '封建測試島');
  const feudal = createInitialFeudalState(13);
  island.civilization.feudal = feudal;

  const baseCap = getHousingCapacity(feudal.housing);
  assert.equal(baseCap.commonerCap, 24);
  assert.equal(baseCap.officialCap, 2);

  feudal.housing.commonerLevel = 2;
  feudal.housing.commonerCount = 3;
  assert.equal(getHousingCapacity(feudal.housing).commonerCap, 60);

  const baseRoad = getRoadBonuses(feudal.roads);
  assert.equal(baseRoad.speedMult, 1);
  feudal.roads.level = 2;
  const stoneRoad = getRoadBonuses(feudal.roads);
  assert.ok(stoneRoad.speedMult > 1.1);
  assert.equal(stoneRoad.tradeBonusPct, 12);
  assert.equal(stoneRoad.taxBonusPct, 8);

  const baseDef = computeIslandDefensePower(island);
  feudal.order.wallLevel = 2;
  feudal.order.armyCount = 6;
  const fortifiedDef = computeIslandDefensePower(island);
  assert.ok(fortifiedDef > baseDef + 50);

  feudal.riotActive = true;
  const riotDef = computeIslandDefensePower(island);
  assert.ok(riotDef < fortifiedDef);
});

test('feudal daily settlement collects tax, pays salaries, and triggers corruption/flight/riot consequences', () => {
  const island = createInitialIslandState('feudal-settle', '稅薪測試島');
  island.day = 14;
  island.civilization.era = 'feudal';
  island.civilization.treasury = { wood: 1000, stone: 300, iron: 500, coal: 0, gold: 20, food: 1200, water: 1200 };
  const feudal = createInitialFeudalState(13);
  island.civilization.feudal = feudal;
  const market = createInitialTalentMarket(13, 'feudal');
  const cand = {
    ...generateTalentCandidates(13, 0, 'feudal', 1)[0],
    loyalty: 80,
    age: 35,
    health: 95,
    sick: false,
    rank: 'clerk' as const,
    dailySalaryGold: 2,
    dailySalaryFood: 10,
  };
  market.hired = [cand];
  market.directors = { [cand.department]: cand.id };
  island.civilization.talentMarket = market;

  const taxEst = getDailyTaxEstimate(feudal);
  const res = runFeudalDailySettlement(island, feudal, market);
  assert.equal(res.taxGold, taxEst.goldTax);
  assert.equal(res.salaryGoldPaid, 2);
  // Aging bug fixed: +1 yr only on days divisible by 6 (Day 14 stays 35!)
  assert.equal(cand.age, 35);
  assert.ok(feudal.ledger.some((l) => l.category === 'tax'));
  assert.ok(feudal.ledger.some((l) => l.category === 'salary'));

  // Force unpaid payroll + low loyalty -> corruption embezzlement & loyalty drop
  island.civilization.treasury.gold = 0;
  island.civilization.treasury.food = 0;
  cand.dailySalaryGold = 999;
  cand.dailySalaryFood = 999;
  cand.loyalty = 40;
  const unpaidRes = runFeudalDailySettlement(island, feudal, market);
  assert.equal(unpaidRes.unpaidNames.length, 1);
  assert.ok(unpaidRes.corruptedGold > 0);
  assert.ok((cand.loyalty ?? 100) < 40);
  assert.ok(feudal.ledger.some((l) => l.category === 'corruption'));

  // Slowdown applies when loyalty < 45
  const slowedBonuses = computeTalentBonuses(market);
  assert.ok(Object.values(slowedBonuses).every((v) => typeof v !== 'number' || v < 60));

  // Force extreme high tax + low mood -> flight & riot
  feudal.taxRate = 'high';
  feudal.order.publicOrder = 20;
  for (const g of feudal.population) g.mood = 20;
  const riotRes = runFeudalDailySettlement(island, feudal, market);
  assert.equal(riotRes.riotTriggered, true);
  assert.ok(riotRes.fledCount > 0);
  assert.equal(feudal.riotActive, true);

  const steps = getFeudalGuideSteps(island);
  assert.equal(steps.length, 6);
});

test('Three Provinces, Chancellor coordination, Six Ministries, and Shen Feng preservation', () => {
  assert.equal(MINISTRY_ORDER.length, 6);
  assert.equal(TALENT_DEPARTMENTS.agriculture.parentMinistry, 'revenue');

  // Construct an island resembling Day 18 main save with Shen Feng in agriculture (+65%)
  const island = createInitialIslandState('court-test', '六部三省測試島');
  island.day = 18;
  island.civilization.era = 'feudal';
  island.civilization.slaves = 48;
  island.civilization.treasury = { wood: 7818, stone: 266, iron: 13372, coal: 0, gold: 25, food: 46875, water: 29815 };

  const feudal = createInitialFeudalState(18);
  feudal.housing.commonerCount = 3;
  island.civilization.feudal = feudal;

  const shenFeng = {
    id: 'tal-d15-r0-2-agriculture',
    name: '沈豐',
    title: '尚書 · 農業',
    avatar: '🌾',
    department: 'agriculture' as const,
    stars: 4 as const,
    rarity: 'epic' as const,
    rank: 'minister' as const,
    loyalty: 100,
    age: 34,
    health: 98,
    sick: false,
    heirId: 'tal-d15-r0-2-agriculture',
    stats: { farming: 92, crafting: 60, combat: 40, command: 85 },
    autoSkillLabel: '司農屯墾',
    bonusPct: 42,
    hireCostGold: 2,
    hireCostFood: 55,
    hireCostWood: 40,
    dailySalaryGold: 2,
    dailySalaryFood: 45,
    hiredDay: 15,
    assignedDepartment: 'agriculture' as const,
    unpaidDays: 0,
    bio: '原存檔司農司主管',
  };

  const market = createInitialTalentMarket(18, 'feudal');
  market.hired = [shenFeng];
  market.directors = { agriculture: shenFeng.id };
  island.civilization.talentMarket = market;

  // Non-destructive top-up keeps Shen Feng intact and adds Court candidates
  const ensuredMarket = ensureTalentMarket(island);
  assert.equal(ensuredMarket.directors.agriculture, shenFeng.id);
  assert.equal(ensuredMarket.hired[0].name, '沈豐');

  // Vacant Chancellor yields 0.85 coordination penalty on Six Ministries, while Shen Feng stays +65%
  const vacantBonuses = computeTalentBonuses(ensuredMarket);
  assert.equal(vacantBonuses.chancellorActive, false);
  assert.equal(vacantBonuses.chancellorCoordMult, 0.85);
  assert.equal(vacantBonuses.agriculturePct, 65);

  // Appointing a Chancellor + Six Ministry Ministers lifts coordination & ministry outputs
  const chancellor = {
    ...shenFeng,
    id: 'tal-chancellor-1',
    name: '諸葛策',
    department: 'chancellor' as const,
    assignedDepartment: 'chancellor' as const,
    bonusPct: 30,
    loyalty: 92,
  };
  const worksMin = {
    ...shenFeng,
    id: 'tal-works-1',
    name: '魯班石',
    department: 'works' as const,
    assignedDepartment: 'works' as const,
    bonusPct: 40,
    loyalty: 90,
  };
  const warMin = {
    ...shenFeng,
    id: 'tal-war-1',
    name: '岳飛將',
    department: 'war' as const,
    assignedDepartment: 'war' as const,
    bonusPct: 40,
    loyalty: 90,
  };
  const revenueMin = {
    ...shenFeng,
    id: 'tal-rev-1',
    name: '桑弘羊',
    department: 'revenue' as const,
    assignedDepartment: 'revenue' as const,
    bonusPct: 40,
    loyalty: 90,
  };
  ensuredMarket.hired.push(chancellor, worksMin, warMin, revenueMin);
  ensuredMarket.directors.chancellor = chancellor.id;
  ensuredMarket.directors.works = worksMin.id;
  ensuredMarket.directors.war = warMin.id;
  ensuredMarket.directors.revenue = revenueMin.id;

  const activeBonuses = computeTalentBonuses(ensuredMarket);
  assert.equal(activeBonuses.chancellorActive, true);
  assert.ok(activeBonuses.chancellorCoordMult > 1.2);
  assert.equal(activeBonuses.agriculturePct, 65);
  assert.ok(activeBonuses.worksPct > 40);
  assert.ok(activeBonuses.warPct > 40);
  assert.ok(activeBonuses.revenuePct > 40);

  // Works cost discount & Defense boost scale with real numbers
  const govState = ensureFeudalState(island);
  govState.government!.provinces.zhongshuDraft = 'great_works';
  govState.government!.provinces.menxiaStatus = 'approved';
  const worksMult = getWorksBuildCostMultiplier(govState, activeBonuses.worksPct);
  assert.ok(worksMult < 0.85);
  assert.ok(scaleBuildCost(100, worksMult) < 85);

  const defBase = computeIslandDefensePower({
    ...island,
    civilization: { ...island.civilization, talentMarket: undefined },
  });
  govState.government!.armyDrillBonus = 15;
  govState.government!.provinces.zhongshuDraft = 'martial_wall';
  const defWithWarMinistry = computeIslandDefensePower(island);
  assert.ok(defWithWarMinistry > defBase + 20);

  // Three Provinces Menxia policy review approves & applies draft
  govState.government!.provinces.zhongshuDraft = 'rites_edu';
  const menxia = evaluateMenxiaPolicy(govState, ensuredMarket);
  assert.equal(menxia.status, 'approved');
  assert.equal(govState.government!.provinces.zhongshuDraft, 'rites_edu');

  // Tax boost from Revenue Ministry + Daily Settlement produces Chancellor & Ministry logs
  const baseTax = getDailyTaxEstimate(govState, 0);
  const boostedTax = getDailyTaxEstimate(govState, activeBonuses.revenuePct);
  assert.ok(boostedTax.goldTax >= baseTax.goldTax);
  assert.ok(boostedTax.foodTax > baseTax.foodTax);

  runFeudalDailySettlement(island, govState, ensuredMarket);
  assert.ok((govState.government?.chancellorReports.length ?? 0) > 0);
  assert.ok(Boolean(govState.government?.ministryLogs.works));
});

test('Feudal memorial consultation and approval execute real conscription, treasury, ration, and farming shifts', () => {
  const island = createInitialIslandState('memorial-test', '奏摺議論測試島');
  island.day = 19;
  island.civilization.era = 'feudal';
  island.civilization.slaves = 48;
  island.civilization.treasury = {
    wood: 8768,
    stone: 266,
    iron: 15063,
    coal: 0,
    gold: 15,
    food: 54881,
    water: 33565,
  };
  const feudal = createInitialFeudalState(19);
  island.civilization.feudal = feudal;
  const market = ensureTalentMarket(island);

  const mem = createMemorialProposal(island, feudal, market, 'expand_army');
  feudal.government!.memorials!.unshift(mem);

  // Consult Treasury + 4 Ministries before approval
  const consulted = consultMemorialWithMinistries(island, feudal, market, mem.id);
  assert.ok(consulted);
  assert.equal(consulted.status, 'debated');
  assert.ok(consulted.consultedTreasury);
  assert.equal(consulted.opinions.length, 4);
  const warOpinion = consulted.opinions.find((o) => o.department === 'war');
  const agriOpinion = consulted.opinions.find((o) => o.department === 'agriculture');
  const revOpinion = consulted.opinions.find((o) => o.department === 'revenue');
  const worksOpinion = consulted.opinions.find((o) => o.department === 'works');
  assert.ok(warOpinion && agriOpinion && revOpinion && worksOpinion);
  assert.equal(warOpinion.stance, 'support');

  // Rejecting a secondary proposal keeps treasury and headcount untouched
  const draftExtra = createMemorialProposal(island, feudal, market, 'build_fortress');
  feudal.government!.memorials!.push(draftExtra);
  const goldBeforeReject = island.civilization.treasury.gold;
  const rejectRes = resolveMemorialDecision(island, feudal, market, draftExtra.id, 'reject');
  assert.equal(rejectRes.ok, true);
  assert.equal(draftExtra.status, 'rejected');
  assert.equal(island.civilization.treasury.gold, goldBeforeReject);

  // Approving expand_army shifts farmers -> guards, raises military rations, reduces farmland grain
  const farmersBefore = feudal.population.find((g) => g.id === 'farmers')!.count;
  const armyBefore = feudal.order.armyCount;
  const farmGrainBefore = computeDailyFarmingReport(feudal, 0).farmlandGrain;
  const demandBefore = computeDailyGrainDemand(feudal);
  const defBefore = computeIslandDefensePower(island);

  const approveRes = resolveMemorialDecision(island, feudal, market, mem.id, 'approve');
  assert.equal(approveRes.ok, true);
  assert.equal(mem.status, 'approved');
  assert.equal(island.civilization.treasury.gold, 15 - mem.costGold);
  assert.equal(island.civilization.treasury.iron, 15063 - mem.costIron);
  assert.equal(island.civilization.treasury.food, 54881 - mem.costFood);

  const farmersAfter = feudal.population.find((g) => g.id === 'farmers')!.count;
  assert.equal(farmersAfter, farmersBefore - 4);
  assert.equal(feudal.order.armyCount, armyBefore + 4);
  assert.equal(feudal.order.conscriptedFromFarms, 4);

  const farmGrainAfter = computeDailyFarmingReport(feudal, 0).farmlandGrain;
  assert.ok(farmGrainAfter < farmGrainBefore);
  const demandAfter = computeDailyGrainDemand(feudal);
  assert.equal(demandAfter.militaryRationDemand, demandBefore.militaryRationDemand + 12);
  assert.ok(computeIslandDefensePower(island) > defBefore);
});

test('Grain deficit causes real starvation casualties and high tax triggers active rebellion with 3 interactive resolutions', () => {
  // 1) Grain deficit scenario
  const starveIsland = createInitialIslandState('starve-test', '斷糧測試島');
  starveIsland.day = 20;
  starveIsland.civilization.era = 'feudal';
  starveIsland.civilization.treasury = { wood: 100, stone: 50, iron: 50, coal: 0, gold: 0, food: 0, water: 500 };
  const starveFeudal = createInitialFeudalState(19);
  starveFeudal.farming = {
    farmlandCount: 0,
    farmlandLevel: 1,
    pigFarmCount: 0,
    chickenFarmCount: 0,
    cattleRanchCount: 0,
    lastFeedDay: 0,
  };
  starveIsland.civilization.feudal = starveFeudal;
  const market = ensureTalentMarket(starveIsland);

  const popBefore = starveFeudal.population.reduce((s, g) => s + g.count, 0);
  const report = runFeudalDailySettlement(starveIsland, starveFeudal, market);
  const popAfter = starveFeudal.population.reduce((s, g) => s + g.count, 0);
  assert.ok(report.fledCount > 0);
  assert.ok(starveFeudal.lastPopulationReport);
  assert.ok(starveFeudal.lastPopulationReport.dailyGrainDemand > starveFeudal.lastPopulationReport.dailyGrainProduced);
  assert.ok(starveFeudal.lastPopulationReport.starvedCount > 0);
  assert.ok(starveFeudal.lastPopulationReport.sickCount > 0);
  assert.ok(popAfter < popBefore);

  // 2) High tax consecutive days trigger real rebellion + -25% defense penalty
  const rebIsland = createInitialIslandState('rebellion-test', '高稅造反測試島');
  rebIsland.day = 21;
  rebIsland.civilization.era = 'feudal';
  rebIsland.civilization.treasury = { wood: 500, stone: 200, iron: 200, coal: 0, gold: 20, food: 2000, water: 2000 };
  const rebFeudal = createInitialFeudalState(18);
  rebFeudal.taxRate = 'high';
  rebFeudal.highTaxDays = 2;
  rebFeudal.order.armyCount = 6;
  rebFeudal.population = rebFeudal.population.map((g) => ({ ...g, mood: 34 }));
  rebIsland.civilization.feudal = rebFeudal;

  const defNormal = computeIslandDefensePower(rebIsland);
  const rebReport = runFeudalDailySettlement(rebIsland, rebFeudal, ensureTalentMarket(rebIsland));
  assert.equal(rebFeudal.highTaxDays, 3);
  assert.ok(rebFeudal.activeRebellion);
  assert.equal(rebReport.riotTriggered, true);
  assert.ok((rebFeudal.activeRebellion?.lostFood ?? 0) >= 60);
  const defDuringRebellion = computeIslandDefensePower(rebIsland);
  assert.ok(defDuringRebellion < defNormal);

  // Resolve rebellion via lower_tax, granary_relief, and military_suppress
  const resLower = respondToRebellion(rebIsland, rebFeudal, 'lower_tax');
  assert.equal(resLower.ok, true);
  assert.equal(rebFeudal.activeRebellion, null);
  assert.equal(rebFeudal.taxRate, 'low');

  // Re-trigger to verify granary_relief and military_suppress paths
  rebFeudal.activeRebellion = {
    id: 'reb-test-22',
    triggeredDay: 22,
    reason: '賦稅過重引發民變',
    lostFood: 100,
    defensePenaltyPct: 25,
    rebelStrength: 45,
  };
  const foodBeforeRelief = rebIsland.civilization.treasury.food;
  const resRelief = respondToRebellion(rebIsland, rebFeudal, 'granary_relief');
  assert.equal(resRelief.ok, true);
  assert.equal(rebIsland.civilization.treasury.food, foodBeforeRelief - 200);
  assert.equal(rebFeudal.activeRebellion, null);

  rebFeudal.activeRebellion = {
    id: 'reb-test-23',
    triggeredDay: 23,
    reason: '民怨沸騰聚眾抗稅',
    lostFood: 80,
    defensePenaltyPct: 25,
    rebelStrength: 50,
  };
  const armyBeforeSuppress = rebFeudal.order.armyCount;
  const resSuppress = respondToRebellion(rebIsland, rebFeudal, 'military_suppress');
  assert.equal(resSuppress.ok, true);
  assert.ok(rebFeudal.order.armyCount < armyBeforeSuppress);
  assert.equal(rebFeudal.activeRebellion, null);
});

test('Expanded world continents, land bridges, Lv.4 commoner housing, cities, fortresses, and livestock farming work end-to-end', () => {
  // Walkable frontier regions & connecting bridges
  assert.equal(FRONTIER_REGIONS.length, 3);
  assert.equal(LAND_BRIDGES.length, 3);
  for (const reg of FRONTIER_REGIONS) {
    assert.notEqual(getTerrainAt(reg.x, reg.y), 'deep_sea');
    const landed = clampToWalkableIsland(reg.x, reg.y, false);
    assert.equal(landed.x, reg.x);
    assert.equal(landed.y, reg.y);
  }
  for (const br of LAND_BRIDGES) {
    const midX = Math.round((br.xMin + br.xMax) / 2);
    const midY = Math.round((br.yMin + br.yMax) / 2);
    const onBridge = clampToWalkableIsland(midX, midY, false);
    assert.ok(Math.hypot(onBridge.x - midX, onBridge.y - midY) < 40);
  }
  for (const tpl of CITY_TEMPLATES) {
    assert.notEqual(getTerrainAt(tpl.x, tpl.y), 'deep_sea');
  }

  // Lv.4 commoner housing tier ('民居大院') raises capacity
  assert.equal(COMMONER_HOUSING_TIERS.length, 5);
  assert.equal(COMMONER_HOUSING_TIERS[4].name, '民居大院');
  const feudal = createInitialFeudalState(19);
  feudal.housing.commonerLevel = 4;
  feudal.housing.commonerCount = 2;
  assert.ok(getHousingCapacity(feudal.housing).commonerCap >= 48 * 2);

  // Livestock + farmland production scales with cattle ranch (+12%/ranch) & farmer loss drops output
  const baseFarm = computeDailyFarmingReport(feudal, 0);
  feudal.farming!.pigFarmCount = 2;
  feudal.farming!.chickenFarmCount = 2;
  feudal.farming!.cattleRanchCount = 2;
  const boostedFarm = computeDailyFarmingReport(feudal, 20);
  assert.ok(boostedFarm.pigGrain > 0);
  assert.ok(boostedFarm.chickenGrain > 0);
  assert.ok(boostedFarm.cattleGrain > 0);
  assert.ok(boostedFarm.farmlandGrain > baseFarm.farmlandGrain);

  // Fortress tiers add real island defense power
  const island = createInitialIslandState('empire-test', '開疆拓土測試島');
  island.civilization.era = 'feudal';
  island.civilization.feudal = feudal;
  const defNoFort = computeIslandDefensePower(island);
  feudal.fortresses = [
    {
      id: 'fort-1',
      name: '青州哨堡',
      cityId: 'city-qingzhou',
      x: 8200,
      y: 2800,
      level: 2,
      garrison: 6,
      garrisonCap: FORTRESS_TIERS[1].garrisonCap,
      defenseBonus: FORTRESS_TIERS[1].defenseBonus,
      builtDay: 19,
    },
  ];
  const defWithFort = computeIslandDefensePower(island);
  assert.ok(defWithFort >= defNoFort + FORTRESS_TIERS[1].defenseBonus);
});

test('Systems D-J: distinct military units, productivity techs, real terrain/canals, custom depts, regency lock, autonomous generals, 1M population, and Day-20 migration', () => {
  // 1) System D: 6 distinct military units with differing costs, food, combat, naval & siege stats
  assert.equal(MILITARY_UNIT_ORDER.length, 6);
  const feudal = createInitialFeudalState(20);
  feudal.militaryUnits = { infantry: 2, archer: 2, cavalry: 1, naval: 1, siege: 1, guard: 4 };
  const milSum = computeMilitarySummary(feudal, 0);
  assert.equal(milSum.totalUnits, 11);
  assert.equal(milSum.realSoldiers, 11 * 500);
  assert.ok(milSum.navalPower > 0);
  assert.ok(milSum.siegePower > 0);
  assert.ok(milSum.dailyGrainDemand > 20);

  // 2) System E: Productivity techs directly boost farming, discount build costs, and save grain
  const baseFarm = computeDailyFarmingReport(feudal, 0).totalDailyGrain;
  const baseCostMult = getWorksBuildCostMultiplier(feudal, 0);
  const baseGrain = computeDailyGrainDemand(feudal).totalDemand;
  feudal.techLevels = {
    agri_tech: 2,
    mining_tech: 2,
    build_tech: 2,
    cooking_tech: 2,
    transport_tech: 2,
    admin_tech: 1,
    military_tech: 1,
  };
  const techBonuses = getTechBonuses(feudal.techLevels);
  assert.equal(techBonuses.farmingPct, 36);
  assert.ok(computeDailyFarmingReport(feudal, 0).totalDailyGrain > baseFarm);
  assert.ok(getWorksBuildCostMultiplier(feudal, 0) < baseCostMult);
  assert.ok(computeDailyGrainDemand(feudal).totalDemand < baseGrain);

  // 3) System F: Mountains block movement, hills slow movement, rivers & canals boost farm/trade/speed
  const mt = MOUNTAIN_ZONES[0];
  const mtTopo = getTopographyAt(mt.x, mt.y, [], 'grass');
  assert.equal(mtTopo.kind, 'mountain');
  assert.equal(mtTopo.blocked, true);
  const clamped = clampToWalkableIsland(mt.x, mt.y, false);
  assert.notEqual(getTopographyAt(clamped.x, clamped.y, [], 'grass').kind, 'mountain');

  const rivPt = RIVER_PATHS[0].points[1];
  const rivTopo = getTopographyAt(rivPt.x, rivPt.y, [], 'grass');
  assert.equal(rivTopo.kind, 'river');
  assert.ok(rivTopo.farmBonusPct > 15 && rivTopo.tradeBonusPct > 10);

  const canalTpl = CANAL_TEMPLATES[0];
  feudal.canals = [
    {
      id: canalTpl.id,
      name: canalTpl.name,
      fromX: canalTpl.fromX,
      fromY: canalTpl.fromY,
      toX: canalTpl.toX,
      toY: canalTpl.toY,
      builtDay: 20,
      farmBonusPct: canalTpl.farmBonusPct,
      tradeBonusPct: canalTpl.tradeBonusPct,
      speedBonusPct: canalTpl.speedBonusPct,
    },
  ];
  assert.ok(getCanalAggregateBonuses(feudal.canals).farmBonusPct >= 20);
  const canalMidTopo = getTopographyAt(
    (canalTpl.fromX + canalTpl.toX) / 2,
    (canalTpl.fromY + canalTpl.toY) / 2,
    feudal.canals,
    'grass'
  );
  assert.equal(canalMidTopo.kind, 'canal');
  assert.ok(canalMidTopo.moveMult > 1.1);

  // 4) System G & J: Department requests, custom departments, concise summaries & 1,000,000 population scale
  const island = createInitialIslandState('sys-dj-test', '七系統測試島');
  island.day = 20;
  island.civilization.era = 'feudal';
  island.civilization.treasury = { wood: 8000, stone: 4000, iron: 4000, coal: 200, gold: 100, food: 20000, water: 10000 };
  island.civilization.feudal = feudal;
  const market = ensureTalentMarket(island);
  assert.equal(isCustomDepartmentUnlocked(island).unlocked, true);

  feudal.customDepartments = [
    {
      id: 'cdept-silk',
      name: '江南織造署',
      directorTalentId: market.hired[0]?.id ?? null,
      directorName: '沈豐',
      staffCount: 20,
      dailySalaryGold: 1,
      dailySalaryFood: 40,
      dutyKind: 'commerce',
      bonusPct: CUSTOM_DEPT_DUTIES.commerce.bonusPer10StaffPct * 2,
      createdDay: 20,
      lastSummary: '運作正常',
    },
  ];
  assert.equal(computeCustomDeptBonuses(feudal.customDepartments).commercePct, 10);
  assert.ok(getDailyTaxEstimate(feudal, 0).goldTax > 0);
  const reqRes = resolveDepartmentRequestEffect(island, feudal, 'upgrade_road');
  assert.ok(reqRes.includes('道路升級'));

  // Population scaling: 1:1 official, 1:1000 commoner, 1:500 soldier, expandable past 1,000,000
  feudal.urbanCharterLevel = 7;
  feudal.urbanSettlerUnits = 980;
  const popScaled = getRealPopulationSummary(island, feudal);
  assert.ok(popScaled.realTotalPopulation >= 1_000_000);
  assert.ok(buildConciseDeptDailySummaries(island, feudal, market).length >= 4);

  // 5) System H: Regency memorial execution & low-loyalty embezzlement vs high-loyalty prudent governance
  const faithfulRegent = {
    id: 'tal-faithful',
    name: '張居正',
    avatar: '📜',
    title: '首輔宰相',
    department: 'chancellor' as const,
    rarity: 'epic' as const,
    stars: 5 as const,
    rank: 'minister' as const,
    loyalty: 95,
    bonusPct: 45,
    autoSkillLabel: '統籌六部',
    stats: { chancellor: 92, revenue: 85, personnel: 90 },
    hireCostGold: 2,
    hireCostFood: 20,
    hireCostWood: 0,
    dailySalaryGold: 1,
    dailySalaryFood: 8,
  };
  const corruptRegent = {
    id: 'tal-corrupt',
    name: '嚴嵩',
    avatar: '🐍',
    title: '權相',
    department: 'revenue' as const,
    rarity: 'common' as const,
    stars: 3 as const,
    rank: 'clerk' as const,
    loyalty: 35,
    bonusPct: 18,
    autoSkillLabel: '聚斂',
    stats: { revenue: 60, chancellor: 50 },
    hireCostGold: 1,
    hireCostFood: 10,
    hireCostWood: 0,
    dailySalaryGold: 1,
    dailySalaryFood: 5,
  };
  market.hired = [faithfulRegent, corruptRegent];
  feudal.regency = {
    authorityHolder: 'regent',
    regentTalentId: corruptRegent.id,
    regentName: corruptRegent.name,
    regentLoyalty: 35,
    regentAbility: 55,
    delegatedDay: 20,
    returnedDay: null,
    inPersonalExpedition: true,
    expeditionTargetId: 'outpost-1',
    expeditionTargetName: '北礁島',
    logs: [],
  };
  const goldBeforeEmbezzle = island.civilization.treasury.gold;
  const corruptLogs = runRegentMemorialStep(island, feudal, market, resolveMemorialDecision, createMemorialProposal);
  assert.ok(corruptLogs.some((l) => l.decision === 'embezzled'));
  assert.ok(island.civilization.treasury.gold < goldBeforeEmbezzle);

  // 6) System I: Conversational command parsing & autonomous general campaign
  assert.equal(parseGeneralDirective('寡不敵眾就撤退'), 'retreat_if_outnumbered');
  assert.equal(parseGeneralDirective('守住要塞'), 'hold_fortress');
  assert.equal(parseGeneralDirective(''), 'full_autonomy');

  const retreatCampaign = simulateGeneralCampaign({
    island,
    feudal,
    general: faithfulRegent,
    targetId: 'outpost-hard',
    targetName: '重防海堡',
    enemyStrength: 500,
    isIslandAssault: true,
    commandText: '寡不敵眾就撤退',
    unitsCommitted: { infantry: 1, archer: 1 },
  });
  assert.equal(retreatCampaign.outcome, 'tactical_retreat');
  assert.ok(retreatCampaign.decisions.length >= 2);

  // 7) Day-20 main snapshot migration preserves Shen Feng, emancipates 48 slaves into citizens, preserves 3 huts, Lv.1 road, and gains 48,000 free taxpayers
  const day20Fixture = createInitialIslandState('main', '永恆群島');
  day20Fixture.day = 20;
  day20Fixture.civilization.era = 'feudal';
  day20Fixture.civilization.slaves = 48;
  day20Fixture.civilization.talentMarket!.hired = [
    {
      id: 'tal-shenfeng',
      name: '沈豐',
      avatar: '🌾',
      title: '司農司尚書',
      department: 'agriculture',
      rarity: 'epic',
      stars: 5,
      rank: 'minister',
      loyalty: 100,
      bonusPct: 65,
      autoSkillLabel: '農業+65%',
      stats: { agriculture: 90, revenue: 72 },
      hireCostGold: 2,
      hireCostFood: 20,
      hireCostWood: 0,
      dailySalaryGold: 1,
      dailySalaryFood: 8,
    },
  ];
  day20Fixture.civilization.talentMarket!.directors = { agriculture: 'tal-shenfeng' };
  const rawDay20Feudal = createInitialFeudalState(20);
  delete (rawDay20Feudal as Partial<typeof rawDay20Feudal>).militaryUnits;
  delete (rawDay20Feudal as Partial<typeof rawDay20Feudal>).regency;
  rawDay20Feudal.housing.commonerCount = 3;
  rawDay20Feudal.roads.level = 1;
  rawDay20Feudal.heirId = 'tal-shenfeng';
  rawDay20Feudal.order.armyCount = 4;
  day20Fixture.civilization.feudal = rawDay20Feudal;

  const migrated = restoreIslandSnapshot('main', JSON.parse(JSON.stringify(day20Fixture)));
  assert.ok(migrated);
  assert.equal(migrated.day, 20);
  assert.equal(migrated.civilization.slaves, 0);
  assert.equal(migrated.civilization.feudal?.slaveryAbolished, true);
  assert.equal(migrated.civilization.feudal?.emancipatedSlavesCount, 48);
  assert.equal(migrated.civilization.talentMarket?.hired[0]?.name, '沈豐');
  assert.equal(migrated.civilization.feudal?.housing.commonerCount, 3);
  assert.equal(migrated.civilization.feudal?.roads.level, 1);
  assert.equal(migrated.civilization.feudal?.militaryUnits?.guard, 4);
  assert.equal(migrated.civilization.feudal?.regency?.authorityHolder, 'monarch');
  const migratedPop = getRealPopulationSummary(migrated, migrated.civilization.feudal!);
  assert.equal(migratedPop.realTotalPopulation, 74001);
});

test('Royal guard escorts (2-4), city night safety, harvest disasters, caravans/bandits, cabinet, dialogue & spy agency', () => {
  const island = createInitialIslandState('gov-test', '治理測試島');
  island.day = 32;
  island.civilization.era = 'feudal';
  island.civilization.treasury = { wood: 2000, stone: 300, iron: 500, coal: 0, gold: 40, food: 3000, water: 3000 };
  const feudal = createInitialFeudalState(32);
  feudal.cities = [
    {
      id: 'west_oasis',
      templateId: 'city_west_oasis',
      name: '西境綠洲鎮',
      regionLabel: '西方沙漠綠洲',
      x: 2150,
      y: 2860,
      level: 1,
      fortressLevel: 0,
      population: 10,
      commonerHouseCount: 2,
      commonerHouseLevel: 1,
      dailyTaxGold: 2,
      dailyFoodOutput: 12,
      defenseBonus: 20,
      mood: 75,
      foundedDay: 25,
    },
  ];
  island.civilization.feudal = feudal;
  const market = ensureTalentMarket(island);
  ensureGovernanceExtensions(island, feudal);

  // Royal Guard Escort scales cleanly from 2 to 4 in feudal era
  feudal.militaryUnits!.guard = 2;
  feudal.order.wallLevel = 0;
  feudal.fortresses = [];
  const baseGuards = computeRoyalGuardEscortCount(island);
  assert.ok(baseGuards >= 2 && baseGuards <= 4);
  feudal.militaryUnits!.guard = 8;
  feudal.order.wallLevel = 2;
  assert.equal(computeRoyalGuardEscortCount(island), 4);

  // City night safety: safe inside capital when publicOrder >= 35, unsafe outside walls or low order
  feudal.order.publicOrder = 70;
  assert.equal(isInsideSafeCityZone(island, island.structures.campfireX, island.structures.campfireY), true);
  assert.equal(isInsideSafeCityZone(island, island.structures.campfireX + 1200, island.structures.campfireY + 900), false);
  feudal.order.publicOrder = 25;
  assert.equal(isInsideSafeCityZone(island, island.structures.campfireX, island.structures.campfireY), false);
  feudal.order.publicOrder = 70;

  // Harvest rolling produces valid kinds & multipliers
  const seenKinds = new Set<string>();
  for (let d = 1; d <= 30; d++) {
    const h = rollHarvestForDay(d, 'main');
    seenKinds.add(h.kind);
    assert.ok(h.yieldMult >= 0.4 && h.yieldMult <= 1.3);
  }
  assert.ok(seenKinds.size >= 3);

  // Trade caravans spawn and advance
  stepTradeCaravansAndBandits(island, feudal);
  assert.ok((feudal.caravans?.length ?? 0) >= 1);

  // Aging fix: Day 30 -> +1 year; Day 31 -> unchanged
  const testMin = {
    ...generateTalentCandidates(30, 0, 'feudal', 1)[0],
    age: 50,
    health: 90,
    loyalty: 85,
  };
  ensureMinisterPsychology(testMin);
  market.hired = [testMin];
  island.day = 31;
  runFeudalDailySettlement(island, feudal, market);
  assert.equal(testMin.age, 50);
  island.day = 36;
  runFeudalDailySettlement(island, feudal, market);
  assert.equal(testMin.age, 51);

  // Cabinet brief collects pending memorials
  const brief = buildCabinetBrief(island, feudal);
  assert.ok(brief.authorName.length > 0);
  assert.ok(brief.summary.length > 0);

  // Direct minister dialogue changes loyalty/trust and logs reply
  const dlg = generateMinisterDialogueReply(island.day, testMin, 'appease', '辛苦卿家了');
  assert.ok(dlg.reply.length > 0);
  assert.ok((testMin.dialogueLogs?.length ?? 0) >= 1);

  // Spy investigation creates report with accuracy metadata
  const spy = feudal.spyAgency!;
  spy.established = true;
  const rep = runSpyInvestigation(island.day, spy, testMin, testMin);
  assert.ok(rep.detail.includes('情報可信度'));
  assert.equal(spy.reports.length, 1);
});

test('imperial palace expansion has 15 functional rooms, tighter zoom/larger sprites in smaller halls, collision blockers, and 2 Three.js 3D pilot rooms', () => {
  assert.equal(PALACE_ROOM_SPECS.length, 15);
  assert.deepEqual(PALACE_3D_PILOT_IDS, ['throne', 'bedchamber']);

  const expectedIds = [
    'throne',
    'study',
    'bedchamber',
    'garden',
    'courtyard',
    'west_corridor',
    'east_corridor',
    'palace_gate',
    'east_side_hall',
    'west_side_hall',
    'inner_courtyard',
    'imperial_kitchen',
    'treasury_vault',
    'servants_quarters',
    'south_corridor',
  ];
  for (const id of expectedIds) {
    const spec = PALACE_ROOM_SPEC_MAP[id as keyof typeof PALACE_ROOM_SPEC_MAP];
    assert.ok(spec, `missing palace room spec: ${id}`);
    assert.ok(spec.props.length >= 4, `${id} should have furniture props`);
    assert.ok(spec.doors.length >= 1, `${id} should have at least one door`);
    assert.ok(spec.npcs.length >= 1, `${id} should have living NPCs`);
    for (const d of spec.doors) {
      assert.ok(PALACE_ROOM_SPEC_MAP[d.targetRoomId], `${id} door targets invalid room ${d.targetRoomId}`);
    }
  }

  // Smaller halls zoom closer and render visibly larger sprites than the grand throne hall
  const throne = PALACE_ROOM_SPEC_MAP.throne;
  assert.ok(PALACE_ROOM_SPEC_MAP.study.detailSpriteScale > throne.detailSpriteScale);
  assert.ok(PALACE_ROOM_SPEC_MAP.bedchamber.detailSpriteScale > throne.detailSpriteScale);
  assert.ok(PALACE_ROOM_SPEC_MAP.imperial_kitchen.detailSpriteScale > throne.detailSpriteScale);
  assert.ok(PALACE_ROOM_SPEC_MAP.treasury_vault.detailSpriteScale > throne.detailSpriteScale);
  assert.ok(PALACE_ROOM_SPEC_MAP.servants_quarters.detailSpriteScale > throne.detailSpriteScale);
  assert.ok(getPalaceRoomZoom('imperial_kitchen', true) > getPalaceRoomZoom('throne', true));
  assert.ok(getPalaceRoomZoom('study', false) > getPalaceRoomZoom('throne', false));

  // Verify real collision on outer walls and solid furniture inside new rooms
  assert.equal(getPalaceRoomBlocker('imperial_kitchen', 2, 50), '宮殿高牆');
  assert.ok(getPalaceRoomBlocker('imperial_kitchen', 22, 20) !== null);
  const clamped = clampPalaceRoomPoint('imperial_kitchen', 2, 2, 54, 66);
  assert.ok(clamped.x >= 8 && clamped.y >= 10);
  assert.ok(clamped.blockedBy !== undefined);
});




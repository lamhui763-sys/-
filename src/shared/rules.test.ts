import test from 'node:test';
import assert from 'node:assert/strict';
import { fbm2, perlin2 } from './noise';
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
  OUTPOST_TEMPLATES,
  resolveNavalExpedition,
  restoreIslandSnapshot,
  shouldRestoreIslandSnapshot,
  WEST_OASIS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './rules';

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
  assert.equal(WORLD_WIDTH, 7600);
  assert.equal(WORLD_HEIGHT, 5600);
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






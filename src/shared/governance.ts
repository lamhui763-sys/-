/**
 * Deep Feudal Governance, Rebalance, Caravans, Bandits, Cabinet,
 * AI Ministers, East Depot Spy Agency & Royal Guard Escort Logic.
 */

import { ISLAND_CENTER_X, ISLAND_CENTER_Y } from './rules';
import { getTalentOverallAbility } from './systems';
import type {
  BanditState,
  CabinetBrief,
  CabinetState,
  ChancellorDuty,
  CivilizationTreasury,
  FeudalState,
  HarvestEventState,
  HarvestKind,
  IslandState,
  MarketItemKey,
  MinisterAccusation,
  MinisterDialogueLog,
  MinisterDialogueSuggestion,
  MinisterRebellionEvent,
  PlagueEventState,
  PriceOfficeState,
  PriceReportEntry,
  SpyAgencyState,
  SpyReport,
  TalentCandidate,
  TalentMarketState,
  TradeCaravan,
} from './types';

export const MARKET_LABELS_ZH: Record<MarketItemKey, string> = {
  wood: '原木',
  stone: '石料',
  iron: '鐵礦',
  coal: '煤炭',
  food: '糧食',
  water: '淡水',
};

export const CHANCELLOR_DUTY_LABELS: Record<ChancellorDuty, string> = {
  civil: '文政・六部',
  military: '軍政・兵馬',
  domestic: '內政・農商',
  diplomacy: '外交・藩屬',
};

export const PERSONALITY_LABELS_ZH: Record<NonNullable<TalentCandidate['personality']>, string> = {
  upright: '剛直',
  cautious: '謹慎',
  ambitious: '雄才',
  greedy: '貪戀',
  cunning: '機變',
  heroic: '忠勇',
};

/**
 * Emperor Royal Guard Escort count (2 to 4 guards).
 * Determined by era defenses, city walls, fortresses, and royal guard regiments.
 */
export function computeRoyalGuardEscortCount(
  island: Pick<IslandState, 'civilization'>,
  feudal?: FeudalState | null
): number {
  if (island.civilization.era !== 'feudal' && island.civilization.era !== 'industrial' && island.civilization.era !== 'modern') {
    return 0;
  }
  const f = feudal ?? island.civilization.feudal;
  if (!f) return 2;
  let count = 2;
  const guardUnits = f.militaryUnits?.guard ?? f.order?.armyCount ?? 0;
  if (guardUnits >= 4 || (f.order?.wallLevel ?? 0) >= 1 || (f.fortresses?.length ?? 0) >= 1) {
    count += 1;
  }
  if (guardUnits >= 7 || (f.order?.wallLevel ?? 0) >= 2 || Boolean(island.civilization.talentMarket?.directors?.war)) {
    count += 1;
  }
  return Math.max(2, Math.min(4, count));
}

/**
 * Returns true if (x, y) is safely inside a walled city or capital urban zone
 * where night bandits do not attack unless public order collapses below 35.
 */
export function isInsideSafeCityZone(island: IslandState, x: number, y: number): boolean {
  const f = island.civilization.feudal;
  const orderOk = !f || f.order.publicOrder >= 35;
  if (!orderOk) return false;

  const capX = (island.structures.campfireX + island.structures.shelterX) / 2;
  const capY = (island.structures.campfireY + island.structures.shelterY) / 2;
  const capRadius = island.civilization.era === 'feudal' ? 420 : 210;
  if (Math.hypot(x - capX, y - capY) <= capRadius) return true;

  for (const city of f?.cities ?? []) {
    if (Math.hypot(x - city.x, y - city.y) <= 280 + city.level * 40) return true;
  }
  for (const fort of f?.fortresses ?? []) {
    if (Math.hypot(x - fort.x, y - fort.y) <= 210 + fort.level * 30) return true;
  }
  // Safe harbor fallback near center island spawn
  if (Math.hypot(x - ISLAND_CENTER_X, y - ISLAND_CENTER_Y) <= 260 && island.civilization.era === 'feudal') {
    return true;
  }
  return false;
}

/**
 * Consistent minister ability display used identically across Court, Regency, and General campaigns.
 */
export function getUnifiedMinisterAbility(tal?: TalentCandidate | null): {
  overall: number;
  war: number;
  admin: number;
} {
  if (!tal) return { overall: 0, war: 0, admin: 0 };
  const overall = getTalentOverallAbility(tal);
  const war = Math.round(tal.stats?.war ?? tal.stats?.[tal.department] ?? overall);
  const admin = Math.round(tal.stats?.chancellor ?? tal.stats?.revenue ?? tal.stats?.personnel ?? overall);
  return { overall, war, admin };
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Ensures every hired minister has AI personality, ambition, trust, and alignment fields
 * without overwriting existing evolved state.
 */
export function ensureMinisterPsychology(tal: TalentCandidate): void {
  const h = hashSeed(tal.id + tal.name);
  if (tal.ambition === undefined) {
    tal.ambition = 22 + (h % 56); // 22..77
  }
  if (!tal.personality) {
    const personalities: Array<NonNullable<TalentCandidate['personality']>> = [
      'upright', 'cautious', 'ambitious', 'greedy', 'cunning', 'heroic',
    ];
    // Preserve famous historical flavors softly (still able to drift!)
    if (tal.name.includes('包拯') || tal.name.includes('沈豐') || tal.name.includes('宋慈')) {
      tal.personality = 'upright';
    } else if (tal.name.includes('李靖') || tal.name.includes('岳飛')) {
      tal.personality = 'heroic';
    } else if (tal.name.includes('張居正')) {
      tal.personality = 'ambitious';
    } else {
      tal.personality = personalities[h % personalities.length];
    }
  }
  if (!tal.trueAlignment) {
    const loy = tal.loyalty ?? 75;
    if (loy >= 70) tal.trueAlignment = 'loyal';
    else if (tal.personality === 'greedy') tal.trueAlignment = 'corrupt';
    else if (tal.ambition >= 65) tal.trueAlignment = 'opportunist';
    else tal.trueAlignment = 'loyal';
  }
  if (tal.trust === undefined) tal.trust = Math.min(95, Math.max(40, tal.loyalty ?? 75));
  if (tal.privatePower === undefined) tal.privatePower = tal.rank === 'minister' ? 28 : tal.rank === 'deputy' ? 18 : 8;
  if (tal.suspicionLevel === undefined) tal.suspicionLevel = 0;
  if (!Array.isArray(tal.rumorSigns)) tal.rumorSigns = [];
  if (tal.arrested === undefined) tal.arrested = false;
  if (!Array.isArray(tal.dialogueLogs)) tal.dialogueLogs = [];
}

export function ensureGovernanceExtensions(island: IslandState, feudal: FeudalState): void {
  const day = island.day;

  if (!feudal.harvest) {
    feudal.harvest = {
      kind: 'normal',
      label: '風調雨順',
      yieldMult: 1.0,
      taxReliefRecommended: false,
      taxReliefActive: false,
      description: '各地氣候平穩，農田與牧場照常收成。',
      day,
    };
  }
  if (!feudal.plague) {
    feudal.plague = {
      active: false,
      label: '安康無疫',
      daysLeft: 0,
      severity: 0,
      popLossTotal: 0,
    };
  }
  if (!feudal.bandits) {
    feudal.bandits = {
      threatLevel: 24,
      banditCount: 2,
      raidedGoldTotal: 0,
      raidedGoodsTotal: 0,
      lastClearedDay: day,
      routeStatus: {},
    };
  }
  if (!Array.isArray(feudal.caravans)) {
    feudal.caravans = [];
  }
  if (!feudal.priceOffice) {
    feudal.priceOffice = {
      established: true,
      reserveFood: 1200,
      reserveStone: 180,
      lastReportDay: day,
      lastReport: buildPriceReport(feudal),
      interventionNote: '市舶司・平準署已設立，每日監察六類物價並平抑糧石波動。',
      crackdownCount: 0,
    };
  }
  if (!feudal.cabinet) {
    const market = island.civilization.talentMarket;
    const chancId = market?.directors.chancellor ?? null;
    const warId = market?.directors.war ?? null;
    feudal.cabinet = {
      leftChancellorId: chancId,
      leftDuty: 'civil',
      rightChancellorId: warId && warId !== chancId ? warId : null,
      rightDuty: 'military',
      currentBrief: null,
      briefHistory: [],
    };
  }
  if (!feudal.spyAgency) {
    feudal.spyAgency = {
      established: false,
      name: '東廠緝事衙門',
      directorTalentId: null,
      agentCount: 4,
      dailyFundingGold: 2,
      abuseLevel: 0,
      reports: [],
    };
  }
  if (feudal.spyAgency && Array.isArray(feudal.spyAgency.reports) && feudal.spyAgency.reports.length > 1) {
    const seenSpy = new Set<string>();
    feudal.spyAgency.reports = feudal.spyAgency.reports.filter((rep) => {
      if (!rep) return false;
      const key = `${rep.day}::${rep.targetTalentId}`;
      if (seenSpy.has(key)) return false;
      seenSpy.add(key);
      return true;
    });
  }
  if (feudal.regency && Array.isArray(feudal.regency.logs) && feudal.regency.logs.length > 1) {
    const seenDayTitle = new Set<string>();
    feudal.regency.logs = feudal.regency.logs.filter((lg) => {
      if (!lg) return false;
      const key = `${lg.day}::${lg.actionTitle}::${lg.decision}`;
      if (seenDayTitle.has(key)) return false;
      seenDayTitle.add(key);
      return true;
    });
  }
  if (!Array.isArray(feudal.accusations)) feudal.accusations = [];
  if (!Array.isArray(feudal.ministerRebellions)) feudal.ministerRebellions = [];
  if (feudal.embezzledFoodTotal === undefined) feudal.embezzledFoodTotal = 0;

  if (island.civilization.talentMarket) {
    for (const tal of island.civilization.talentMarket.hired) {
      ensureMinisterPsychology(tal);
    }
  }
}

export function buildPriceReport(feudal: FeudalState): PriceReportEntry[] {
  const keys: MarketItemKey[] = ['wood', 'stone', 'iron', 'coal', 'food', 'water'];
  const harvest = feudal.harvest;
  const bandits = feudal.bandits;
  const plague = feudal.plague;
  return keys.map((key) => {
    const item = feudal.market[key];
    const changePct = item.prevPrice > 0 ? Math.round(((item.price - item.prevPrice) / item.prevPrice) * 100) : 0;
    const reasons: string[] = [];
    if (key === 'food' && harvest && harvest.yieldMult < 0.85) {
      if (changePct <= -5) {
        reasons.push(`雖值${harvest.label}，但供給與平準介入壓低糧價`);
      } else if (changePct >= 5) {
        reasons.push(`${harvest.label}推升糧價`);
      } else {
        reasons.push(`${harvest.label}影響，糧價暫穩`);
      }
    }
    if (key === 'food' && harvest && harvest.yieldMult > 1.15) {
      if (changePct >= 5) {
        reasons.push('雖為豐收，但買盤拉升糧價');
      } else {
        reasons.push('豐收糧多壓低價格');
      }
    }
    if (key === 'stone' && item.price > item.basePrice * 1.12) reasons.push('修路建城石材需求暢旺');
    if (key === 'wood' && item.price < item.basePrice * 0.9) reasons.push('原木供給充裕致價格偏低');
    if (key === 'iron' && item.price < item.basePrice * 0.88) reasons.push('鐵礦產能過剩');
    if (bandits && bandits.threatLevel >= 45 && (key === 'stone' || key === 'coal' || key === 'food')) {
      reasons.push(changePct <= -5 ? '山賊仍擾路，但短期供給拉低價位' : '山賊攔路致運費上升');
    }
    if (plague?.active && key === 'food') reasons.push('疫病影響勞力');
    if (item.lastVolume > 0) reasons.push(changePct <= -5 ? '前期買盤後回落' : '近期買入拉抬');
    if (item.lastVolume < 0) reasons.push(changePct >= 5 ? '抛售後需求回升' : '近期抛售壓價');
    return {
      key,
      label: MARKET_LABELS_ZH[key],
      price: Number(item.price.toFixed(4)),
      changePct,
      reason: reasons.length > 0 ? reasons.join('・') : '供需平穩',
    };
  });
}

export function rollHarvestForDay(day: number, seedStr = 'main'): HarvestEventState {
  const h = hashSeed(`${seedStr}-harvest-${day}`) % 100;
  let kind: HarvestKind = 'normal';
  if (h < 18) kind = 'bumper';
  else if (h < 56) kind = 'normal';
  else if (h < 74) kind = 'drought';
  else if (h < 88) kind = 'flood';
  else kind = 'locust';

  const map: Record<HarvestKind, Omit<HarvestEventState, 'day' | 'taxReliefActive'>> = {
    bumper: {
      kind: 'bumper',
      label: '大豐年',
      yieldMult: 1.28,
      taxReliefRecommended: false,
      description: '風調雨順，麥浪盈野，全國農牧收成 +28%。',
    },
    normal: {
      kind: 'normal',
      label: '平年收成',
      yieldMult: 0.92,
      taxReliefRecommended: false,
      description: '天氣尚可，偶有小旱，收成略為平穩。',
    },
    drought: {
      kind: 'drought',
      label: '久旱失收',
      yieldMult: 0.56,
      taxReliefRecommended: true,
      description: '旱象蔓延，田野龜裂，產糧跌至 56%；建議減免田賦以免民變。',
    },
    flood: {
      kind: 'flood',
      label: '洪澇水災',
      yieldMult: 0.50,
      taxReliefRecommended: true,
      description: '河堤漫溢淹沒低田，產糧減半（50%），並伴隨疫病隱患。',
    },
    locust: {
      kind: 'locust',
      label: '蝗災過境',
      yieldMult: 0.42,
      taxReliefRecommended: true,
      description: '蝗群蔽日啃食禾苗，產糧驟降至 42%，必須放糧賑災或減稅！',
    },
  };
  return { ...map[kind], taxReliefActive: false, day };
}

export function stepTradeCaravansAndBandits(
  island: IslandState,
  feudal: FeudalState
): string[] {
  const logs: string[] = [];
  ensureGovernanceExtensions(island, feudal);
  const bandits = feudal.bandits!;
  const cities = feudal.cities ?? [];
  const wallLv = feudal.order.wallLevel ?? 0;
  const armyCount = feudal.order.armyCount ?? 0;

  // Bandit growth if unchecked
  const lawRelief = feudal.order.lawLevel === 'strict' ? -2 : feudal.order.lawLevel === 'lenient' ? 3 : 1;
  const armyDeter = Math.min(5, Math.floor(armyCount / 6) + Math.floor(wallLv * 0.7));
  bandits.threatLevel = Math.max(5, Math.min(100, bandits.threatLevel + 4 + lawRelief - armyDeter));
  bandits.banditCount = Math.max(1, Math.min(12, Math.round(bandits.threatLevel / 10)));

  // Route status per city
  const routeStatus: Record<string, 'safe' | 'risky' | 'blocked'> = {};
  for (const city of cities) {
    routeStatus[city.id] = bandits.threatLevel >= 72 ? 'blocked' : bandits.threatLevel >= 40 ? 'risky' : 'safe';
  }
  bandits.routeStatus = routeStatus;

  // Spawn a caravan if below capacity and cities exist
  if (cities.length > 0 && feudal.caravans!.length < Math.min(4, Math.max(2, cities.length))) {
    const city = cities[island.day % cities.length];
    const goodsPool: MarketItemKey[] = ['wood', 'stone', 'food', 'iron'];
    const goodsKey = goodsPool[(island.day + feudal.caravans!.length) % goodsPool.length];
    const amt = goodsKey === 'food' ? 240 : goodsKey === 'wood' ? 180 : 120;
    const valGold = Math.max(6, Math.round(amt * feudal.market[goodsKey].price * 1.15));
    feudal.caravans!.push({
      id: `caravan-d${island.day}-${feudal.caravans!.length + 1}`,
      fromName: '首府皇城',
      toCityId: city.id,
      toName: city.name,
      goodsKey,
      amount: amt,
      valueGold: valGold,
      progress: 12,
      status: 'traveling',
      lastLog: `自皇城啟程運往${city.name}`,
    });
  }

  // Advance traveling caravans
  const activeCaravans: TradeCaravan[] = [];
  for (const cv of feudal.caravans!) {
    if (cv.status !== 'traveling') continue;
    const route = routeStatus[cv.toCityId] ?? 'risky';
    if (route === 'blocked') {
      cv.lastLog = '山賊封路，商隊停滯不敢前行！';
      activeCaravans.push(cv);
      continue;
    }

    const raidChance = route === 'risky' ? bandits.threatLevel * 0.45 : bandits.threatLevel * 0.14;
    const roll = hashSeed(`${cv.id}-${island.day}`) % 100;
    if (roll < raidChance) {
      cv.status = 'raided';
      const lossGold = Math.round(cv.valueGold * 0.7);
      bandits.raidedGoldTotal += lossGold;
      bandits.raidedGoodsTotal += cv.amount;
      feudal.order.publicOrder = Math.max(10, feudal.order.publicOrder - 3);
      // Scarcity pushes price up
      const mItem = feudal.market[cv.goodsKey];
      mItem.prevPrice = mItem.price;
      mItem.price = Math.min(mItem.basePrice * 2.2, Number((mItem.price * 1.09).toFixed(4)));
      logs.push(`⚠️ 山賊截劫商隊：運往${cv.toName}的 ${cv.amount} ${MARKET_LABELS_ZH[cv.goodsKey]} 被劫，損失折合 ${lossGold} 金，物價波動上升！`);
      continue;
    }

    cv.progress += 48 + Math.min(30, feudal.roads.level * 12);
    if (cv.progress >= 100) {
      cv.status = 'arrived';
      island.civilization.treasury.gold += cv.valueGold;
      logs.push(`🐪 商隊抵達${cv.toName}：交易 ${cv.amount} ${MARKET_LABELS_ZH[cv.goodsKey]}，國庫入帳 +${cv.valueGold} 金！`);
      // Market price drifts slightly on arrival
      const mItem = feudal.market[cv.goodsKey];
      mItem.prevPrice = mItem.price;
      mItem.price = Math.max(mItem.basePrice * 0.45, Number((mItem.price * 0.97).toFixed(4)));
    } else {
      activeCaravans.push(cv);
    }
  }
  feudal.caravans = activeCaravans.slice(-8);
  return logs;
}

/**
 * Generates a unified Cabinet Brief by collecting pending memorials, ranking priorities,
 * computing total gold/food cost, and factoring Left/Right Chancellor ability & trust.
 */
export function buildCabinetBrief(island: IslandState, feudal: FeudalState): CabinetBrief {
  ensureGovernanceExtensions(island, feudal);
  const market = island.civilization.talentMarket!;
  const cab = feudal.cabinet!;
  const byId = new Map(market.hired.map((t) => [t.id, t]));
  const left = cab.leftChancellorId ? byId.get(cab.leftChancellorId) : undefined;
  const right = cab.rightChancellorId ? byId.get(cab.rightChancellorId) : undefined;
  const author = left ?? right ?? market.hired.find((t) => market.directors.chancellor === t.id) ?? market.hired[0];

  const authorAb = author ? getUnifiedMinisterAbility(author).overall : 40;
  const authorTrust = author ? (author.trust ?? author.loyalty ?? 70) : 50;
  const isBiased = Boolean(author && (author.trueAlignment === 'corrupt' || author.trueAlignment === 'rebellious' || authorTrust < 48));
  const quality: CabinetBrief['quality'] = isBiased
    ? 'biased'
    : authorAb >= 72
      ? 'sharp'
      : authorAb >= 52
        ? 'balanced'
        : 'sloppy';

  const pendingMems = (feudal.government?.memorials ?? []).filter(
    (m) => m.status === 'pending' || m.status === 'debated'
  );
  const picked = pendingMems.slice(0, 3);
  const totalGoldCost = picked.reduce((s, m) => s + Math.max(0, m.costGold ?? 0), 0);
  const totalFoodCost = picked.reduce((s, m) => s + Math.max(0, m.costFood ?? 0), 0);

  const qualityNote =
    quality === 'sharp'
      ? '條理分明，已權衡國庫與民心。'
      : quality === 'balanced'
        ? '穩健折衷，收支尚屬合理。'
        : quality === 'biased'
          ? '⚠️ 措辭偏頗，疑似偏袒親信或有所隱瞞！'
          : '帳目粗疏，優先次序略顯紊亂。';

  const summaryParts: string[] = [];
  if (picked.length > 0) {
    summaryParts.push(`彙整 ${picked.length} 份待批奏摺（${picked.map((m) => m.title.replace(/【.*?】/, '').slice(0, 10)).join('、')}）`);
  } else {
    summaryParts.push('六部今日無急奏，內閣建議優先補充石材、整飭治安與賑濟民生');
  }
  if ((feudal.bandits?.threatLevel ?? 0) >= 50) summaryParts.push('山賊威脅偏高，請派兵清剿');
  if (feudal.harvest?.taxReliefRecommended && !feudal.harvest.taxReliefActive) summaryParts.push('遇災年宜減免田賦');

  return {
    day: island.day,
    authorName: author ? `${author.name}（${left?.id === author.id ? '左相' : right?.id === author.id ? '右相' : '內閣'}）` : '值守書吏',
    quality,
    summary: `${summaryParts.join('；')}。${qualityNote}`,
    recommendedAction: picked.length > 0
      ? `建議一次批核 ${picked.length} 項急務（估耗 ${totalGoldCost} 金 / ${totalFoodCost} 糧）`
      : '建議巡查庫房石料與市場平準，視災情放糧',
    totalGoldCost,
    totalFoodCost,
    memorialIds: picked.map((m) => m.id),
    resolved: false,
  };
}

/**
 * Builds a real, formidable MinisterRebellionEvent with actual defector rolls,
 * loyal rebel troops, and multi-general suppression requirements.
 */
export function createFormidableMinisterRebellion(
  island: IslandState,
  feudal: FeudalState,
  market: NonNullable<IslandState['civilization']['talentMarket']>,
  leader: TalentCandidate,
  triggerReason?: string
): MinisterRebellionEvent {
  const day = island.day;
  const monarchPower =
    Math.max(15, feudal.order.armyCount * 8) +
    Math.round(feudal.order.publicOrder * 0.4) +
    Math.min(40, Math.floor(island.civilization.treasury.gold / 5));

  const rebelAb = getUnifiedMinisterAbility(leader).war;
  const citySupported = (feudal.cities ?? []).find(
    (c) => c.governorTalentId === leader.id || c.militaryGeneralTalentId === leader.id
  );
  const signs = Array.from(
    new Set([
      ...(leader.rumorSigns ?? []),
      ...(leader.loyalty !== undefined && leader.loyalty < 40 ? ['忠誠崩潰'] : []),
      ...((leader.privatePower ?? 0) >= 50 ? ['暗養私兵'] : []),
    ])
  ).slice(0, 5);

  // Other wavering ministers/generals check whether to defect and join the rebel leader!
  const defectors: TalentCandidate[] = [];
  for (const other of market.hired) {
    if (other.id === leader.id || other.arrested) continue;
    const oLoy = other.loyalty ?? 75;
    const oAmb = other.ambition ?? 40;
    const oPow = other.privatePower ?? 15;
    const defectScore = (100 - oLoy) * 0.9 + oAmb * 0.35 + oPow * 0.35;
    const isReb = other.trueAlignment === 'rebellious' || other.trueAlignment === 'corrupt';
    if (isReb || (oLoy < 50 && defectScore >= 68)) {
      defectors.push(other);
    }
  }

  const defectorPowerBonus = defectors.reduce(
    (sum, d) => sum + Math.round((d.privatePower ?? 20) * 0.75 + getUnifiedMinisterAbility(d).war * 0.55),
    0
  );
  const isMightyGeneral = rebelAb >= 65 || leader.department === 'war' || leader.department === 'military';
  const rebelArmyUnits = Math.max(
    isMightyGeneral ? 10 : 6,
    Math.round(feudal.order.armyCount * (isMightyGeneral ? 0.55 : 0.35) + (leader.privatePower ?? 30) * 0.14 + defectors.length * 4)
  );
  const rebelPower = Math.round(
    (leader.privatePower ?? 35) * 1.6 +
      rebelAb * (isMightyGeneral ? 2.6 : 1.4) +
      (citySupported ? 65 : 0) +
      (feudal.order.publicOrder < 45 ? 45 : 0) +
      defectorPowerBonus +
      rebelArmyUnits * 6
  );
  const recommendedTroops = Math.max(18, Math.round(rebelArmyUnits * 1.9));
  const recommendedGenerals = isMightyGeneral || defectors.length > 0 ? Math.min(3, 2 + (defectors.length >= 2 ? 1 : 0)) : 2;
  const recommendedGold = Math.round(recommendedTroops * 14 + 180);
  const recommendedFood = Math.round(recommendedTroops * 60 + 900);

  return {
    id: `mreb-d${day}-${leader.id}`,
    day,
    leaderId: leader.id,
    leaderName: leader.name,
    cityName: citySupported?.name ?? '首府午門外',
    rebelPower,
    loyalPower: monarchPower,
    reason:
      triggerReason ??
      `前兆「${signs.join('、') || '私蓄兵力'}」爆發！自恃羽翼已豐（私兵勢力 ${leader.privatePower ?? 30}），起兵直撲皇宮！`,
    active: true,
    rebelArmyUnits,
    generalAbility: rebelAb,
    defectorIds: defectors.map((d) => d.id),
    defectorNames: defectors.map((d) => d.name),
    recommendedGenerals,
    recommendedTroops,
    recommendedGold,
    recommendedFood,
    signs,
    siegeStatus: 'pending',
  };
}

/**
 * Dynamic AI minister alignment drift + rumors + optional rebellion check (NEVER arbitrary forced cliff!).
 */
export function evolveMinistersAndCheckRebellion(
  island: IslandState,
  feudal: FeudalState
): {
  logs: string[];
  newAccusation?: MinisterAccusation | null;
  newRebellion?: MinisterRebellionEvent | null;
} {
  ensureGovernanceExtensions(island, feudal);
  const market = island.civilization.talentMarket!;
  const logs: string[] = [];
  let newAccusation: MinisterAccusation | null = null;
  let newRebellion: MinisterRebellionEvent | null = null;
  const day = island.day;
  const dirIds = new Set(Object.values(market.directors));
  const monarchPower =
    Math.max(15, feudal.order.armyCount * 8) +
    Math.round(feudal.order.publicOrder * 0.4) +
    Math.min(40, Math.floor(island.civilization.treasury.gold / 5));

  for (const tal of market.hired) {
    ensureMinisterPsychology(tal);
    if (tal.arrested) continue;

    const loy = tal.loyalty ?? 75;
    const amb = tal.ambition ?? 40;
    const isAppointed = dirIds.has(tal.id);
    const unpaid = (tal.unpaidDays ?? 0) > 0;

    // Gradual alignment evolution: loyalists can turn bitter if neglected/underpaid; schemers can reform under trust!
    if ((unpaid || loy < 40 || (!isAppointed && amb >= 68)) && tal.trueAlignment === 'loyal') {
      if ((hashSeed(tal.id + day) % 100) < 12) {
        tal.trueAlignment = 'opportunist';
        tal.rumorSigns = [...new Set([...(tal.rumorSigns ?? []), '心懷怨望'])].slice(-4);
        logs.push(`📜 朝堂異動：「${tal.name}」久未重用或受冷落，心志漸生搖擺！`);
      }
    } else if (loy >= 50 && tal.trueAlignment === 'opportunist' && unpaid) {
      if ((hashSeed(tal.id + day + 'c') % 100) < 14) {
        tal.trueAlignment = amb >= 65 ? 'rebellious' : 'corrupt';
      }
    } else if (isAppointed && loy >= 85 && (tal.trust ?? 70) >= 80 && !unpaid && tal.trueAlignment !== 'loyal') {
      if ((hashSeed(tal.id + day + 'r') % 100) < 18) {
        tal.trueAlignment = 'loyal';
        tal.rumorSigns = [];
        logs.push(`✨ 賢君感化：「${tal.name}」深感皇恩信任，已棄暗投明歸心朝廷！`);
      }
    }

    // Power growth for governors or generals holding authority
    const governsCity = (feudal.cities ?? []).some((c) => c.governorTalentId === tal.id);
    const commandsCityArmy = (feudal.cities ?? []).some((c) => c.militaryGeneralTalentId === tal.id);
    if (governsCity && commandsCityArmy) {
      tal.privatePower = Math.min(100, (tal.privatePower ?? 20) + 5);
      tal.rumorSigns = [...new Set([...(tal.rumorSigns ?? []), '總督兼握兵權'])].slice(-4);
    } else if (governsCity || commandsCityArmy) {
      tal.privatePower = Math.min(100, (tal.privatePower ?? 20) + 2);
    } else {
      tal.privatePower = Math.max(5, (tal.privatePower ?? 20) - 1);
    }

    // Accumulate realistic warning signs for corrupt/rebellious ministers
    if (tal.trueAlignment === 'corrupt' || tal.trueAlignment === 'rebellious') {
      const signPool = tal.trueAlignment === 'rebellious'
        ? ['私下結黨', '囤積糧草', '暗養私兵', '散播謠言']
        : ['私扣公款', '結交豪商', '帳目虛報'];
      if ((hashSeed(tal.id + day + 's') % 100) < 28) {
        const picked = signPool[(day + tal.name.length) % signPool.length];
        tal.rumorSigns = [...new Set([...(tal.rumorSigns ?? []), picked])].slice(-4);
        tal.suspicionLevel = Math.min(100, (tal.suspicionLevel ?? 0) + 12);
      }
    }

    // Realistic rebellion check: ONLY if alignment is rebellious, AND calculates own strength vs monarch + popular support!
    if (
      tal.trueAlignment === 'rebellious' &&
      loy < 38 &&
      (tal.privatePower ?? 0) >= 50 &&
      !newRebellion &&
      !(feudal.ministerRebellions ?? []).some((r) => r.active && r.leaderId === tal.id)
    ) {
      const candidateReb = createFormidableMinisterRebellion(island, feudal, market, tal);
      if (candidateReb.rebelPower >= monarchPower * 0.78) {
        newRebellion = candidateReb;
        feudal.ministerRebellions!.unshift(newRebellion);
        feudal.ministerRebellions = feudal.ministerRebellions!.slice(0, 8);
        const defText =
          (newRebellion.defectorNames?.length ?? 0) > 0
            ? `，並拉攏「${newRebellion.defectorNames!.join('、')}」倒戈`
            : '';
        logs.push(
          `🔥 大臣謀反！「${tal.name}」於${newRebellion.cityName}舉兵直撲皇宮${defText}（叛軍戰力 ${newRebellion.rebelPower} vs 朝廷 ${monarchPower}）！請即入宮親征平叛！`
        );
      } else {
        logs.push(`🤫 密風：「${tal.name}」心懷異志，但自知戰力（${candidateReb.rebelPower}）不敵朝廷（${monarchPower}），暫時隱忍待時。`);
      }
    }
  }

  // Occasional court accusation (can be TRUE or SLANDER!)
  if (market.hired.length >= 2 && feudal.accusations!.filter((a) => !a.resolved).length < 2 && (day % 2 === 0)) {
    const h = hashSeed(`acc-${day}-${market.hired.length}`);
    const accuser = market.hired[h % market.hired.length];
    const target = market.hired[(h + 1) % market.hired.length];
    if (accuser.id !== target.id && !accuser.arrested && !target.arrested) {
      const targetBad = target.trueAlignment === 'corrupt' || target.trueAlignment === 'rebellious';
      const accuserBad = accuser.trueAlignment === 'corrupt' || accuser.trueAlignment === 'rebellious';
      const isTrue = targetBad ? true : accuserBad ? false : (h % 3 === 0);
      newAccusation = {
        id: `acc-d${day}-${target.id.slice(-5)}`,
        day,
        accuserId: accuser.id,
        accuserName: accuser.name,
        targetId: target.id,
        targetName: target.name,
        charge: isTrue ? '私下勾結地方、侵吞稅糧' : '疑有結黨營私、心懷怨望之嫌',
        isTrue,
        resolved: false,
      };
      feudal.accusations!.unshift(newAccusation);
      feudal.accusations = feudal.accusations!.slice(0, 10);
      logs.push(`⚖️ 朝臣舉報：「${accuser.name}」彈劾「${target.name}」${newAccusation.charge}（待聖斷真偽）。`);
    }
  }

  // East Depot abuse creep if unchecked
  const spy = feudal.spyAgency;
  if (spy?.established) {
    spy.abuseLevel = Math.min(100, spy.abuseLevel + Math.max(1, Math.floor(spy.agentCount / 4)));
    if (spy.abuseLevel >= 65) {
      feudal.order.publicOrder = Math.max(15, feudal.order.publicOrder - 2);
      logs.push(`👁️ ${spy.name}權勢過盛（濫權度 ${spy.abuseLevel}%），百官人心惶惶！`);
    }
  }

  return { logs, newAccusation, newRebellion };
}

/**
 * Fallible secret spy investigation (East Depot). Accuracy depends on spy director,
 * agent count, target counter-intelligence (cunning/ability), and agency abuse.
 */
export function runSpyInvestigation(
  day: number,
  spy: SpyAgencyState,
  director: TalentCandidate | undefined,
  target: TalentCandidate
): SpyReport {
  ensureMinisterPsychology(target);
  const existingToday = spy.reports.find((r) => r.day === day && r.targetTalentId === target.id);
  if (existingToday) {
    return existingToday;
  }

  const actual = target.trueAlignment ?? 'loyal';
  const dirAb = director ? getUnifiedMinisterAbility(director).overall : 42;
  const targetAb = getUnifiedMinisterAbility(target).overall;
  const accuracyPct = Math.max(
    38,
    Math.min(92, Math.round(58 + (dirAb - targetAb) * 0.45 + spy.agentCount * 2.5 - spy.abuseLevel * 0.18))
  );
  // Deterministic roll per (day, target) — independent of report array length so repeated checks never contradict
  const roll = hashSeed(`spy-${day}-${target.id}`) % 100;
  const wasAccurate = roll < accuracyPct;

  let reportedFinding: SpyReport['reportedFinding'];
  if (wasAccurate) {
    reportedFinding = actual === 'rebellious' ? 'treason' : actual === 'corrupt' || actual === 'opportunist' ? 'suspicious' : 'loyal';
  } else {
    // Realistic fallibility: false positive on innocent, or missed treachery on cunning target
    reportedFinding = actual === 'loyal' ? 'suspicious' : 'loyal';
  }

  const detail =
    reportedFinding === 'treason'
      ? `密探回報：查獲「${target.name}」與外臣密信往來，疑似私蓄死士！`
      : reportedFinding === 'suspicious'
        ? `密探回報：「${target.name}」帳目出入異常，府邸夜有賓客。`
        : `密探回報：「${target.name}」近日安分守己，暫未見異常。`;

  const report: SpyReport = {
    id: `spy-d${day}-${target.id}`,
    day,
    targetTalentId: target.id,
    targetName: target.name,
    reportedFinding,
    actualTruth: actual,
    wasAccurate,
    detail: `${detail}（情報可信度估約 ${accuracyPct}%）`,
  };
  spy.reports = [
    report,
    ...spy.reports.filter((r) => !(r.day === day && r.targetTalentId === target.id)),
  ].slice(0, 12);
  if (reportedFinding !== 'loyal') {
    target.suspicionLevel = Math.min(100, (target.suspicionLevel ?? 0) + (reportedFinding === 'treason' ? 28 : 14));
  }
  return report;
}

/**
 * Derive an actionable policy suggestion from a minister dialogue log.
 * Works for both newly generated replies (with log.suggestion) and already-saved
 * legacy dialogue logs (e.g. Day 70–73 Zhang Juzheng advice).
 */
export function inferSuggestionFromDialogueLog(
  log: Pick<MinisterDialogueLog, 'id' | 'day' | 'reply' | 'intent' | 'suggestion'>,
  tal?: Pick<TalentCandidate, 'id' | 'name'>
): MinisterDialogueSuggestion | null {
  if (log.suggestion) return log.suggestion;
  const reply = log.reply || '';
  const baseId = log.id || `sug-${tal?.id ?? 'min'}-${log.day}-${reply.length}`;

  if (reply.includes('充實石料') && reply.includes('平穩糧價') && reply.includes('減稅')) {
    return {
      id: baseId,
      kind: 'low_tax_stone_grain',
      title: '減稅安民・採石充庫・平穩糧價',
      effectSummary: '稅率降至低稅(5%)、動支15金購石+240（庫存不足時徵發+120石）、平準糧價並補糧倉儲備+150、治安+5、民心+4',
      timingLabel: '即時生效（並套用於次日稅收與民心結算）',
      costGold: 15,
    };
  }
  if (reply.includes('加稅增餉')) {
    return {
      id: baseId,
      kind: 'raise_tax',
      title: '加稅增餉（權臣建議）',
      effectSummary: '稅率升至重稅(20%)、即徵金幣+40、治安-6、民心-5、該臣私權+8',
      timingLabel: '即時生效（並影響次日稅收與治安）',
    };
  }
  if (reply.includes('多賜實權')) {
    return {
      id: baseId,
      kind: 'grant_power',
      title: '加封實權',
      effectSummary: '該臣私權+12、忠誠+6、信任+2',
      timingLabel: '即時生效',
    };
  }
  if (reply.includes('減稅')) {
    return {
      id: baseId,
      kind: 'cut_tax',
      title: '減稅安民',
      effectSummary: '稅率降至低稅(5%)、治安+5、民心+4',
      timingLabel: '即時生效（並影響次日稅收與民心）',
    };
  }
  if (reply.includes('充實石料') || reply.includes('石料')) {
    return {
      id: baseId,
      kind: 'stock_stone',
      title: '採石充庫',
      effectSummary: '動支15金購石+240（庫存不足時徵發+120石）、平準石材儲備',
      timingLabel: '即時生效',
      costGold: 15,
    };
  }
  if (reply.includes('平穩糧價') || reply.includes('糧價')) {
    return {
      id: baseId,
      kind: 'stabilize_grain',
      title: '平準糧價',
      effectSummary: '平抑糧價回基準、糧倉儲備+150、民心+2',
      timingLabel: '即時生效',
    };
  }
  return null;
}

/**
 * Direct interactive dialogue with any minister. Replies reflect true loyalty,
 * ambition, alignment, and personality — loyal speaks candid truth; corrupt/rebellious
 * may flatter, deflect, or conceal.
 */
export function generateMinisterDialogueReply(
  day: number,
  tal: TalentCandidate,
  intent: 'ask_advice' | 'assign_duty' | 'appease' | 'warn' | 'probe',
  promptText?: string,
  context?: { feudal?: FeudalState; treasury?: CivilizationTreasury }
): { reply: string; loyaltyDelta: number; trustDelta: number; suggestion?: MinisterDialogueSuggestion } {
  ensureMinisterPsychology(tal);
  const align = tal.trueAlignment ?? 'loyal';
  const isTruthful = align === 'loyal';
  const isScheming = align === 'corrupt' || align === 'rebellious';
  const prompt = (promptText || '').trim();
  const entryId = `dlg-${day}-${tal.id}-${Date.now()}-${Math.floor(Math.random() * 999)}`;
  const feudal = context?.feudal;
  const treasury = context?.treasury;
  const taxRate = feudal?.taxRate;
  const foodPrice = feudal?.market?.food?.price ?? 0.03;
  const baseFoodPrice = feudal?.market?.food?.basePrice ?? 0.03;
  const stoneNow = treasury?.stone ?? 0;
  const goldNow = treasury?.gold ?? 0;
  const publicOrder = feudal?.order?.publicOrder ?? 75;
  const banditsThreat = feudal?.bandits?.threatLevel ?? 0;
  const seed = hashSeed(`dlg-${day}-${tal.id}-${tal.department}-${(tal.dialogueLogs ?? []).length}`);

  let reply = '';
  let loyaltyDelta = 0;
  let trustDelta = 0;
  let customSuggestion: MinisterDialogueSuggestion | undefined;

  if (intent === 'ask_advice') {
    if (isTruthful) {
      loyaltyDelta = 4;
      trustDelta = 5;
      if (taxRate && taxRate !== 'low' && (feudal?.harvest?.taxReliefRecommended || publicOrder < 68 || seed % 3 === 0)) {
        reply = `第${day}日回稟陛下：現行稅負偏高（治安${publicOrder}%），微臣建議減稅安民，並視國庫金${goldNow}動支採石（現石${stoneNow}）與平穩糧價。`;
        customSuggestion = {
          id: entryId,
          kind: 'low_tax_stone_grain',
          title: '減稅安民・採石充庫・平穩糧價',
          effectSummary: '稅率降至低稅(5%)、動支15金購石+240（庫存不足改徵發+120石）、平準糧價並補糧倉儲備+150、治安+5、民心+4',
          timingLabel: '即時生效（並套用於次日稅收與民心結算）',
          costGold: 15,
        };
      } else if (tal.department === 'works' || stoneNow < 15000 || (seed % 3 === 1 && tal.department !== 'agriculture')) {
        reply = `第${day}日工務奏陳：國庫現存石料 ${stoneNow.toLocaleString()}、金 ${goldNow.toLocaleString()}。${taxRate === 'low' ? '現行已屬低稅(5%)無需再減，' : ''}臣請動支 15 金採石充庫，以備修築城防與道路。`;
        customSuggestion = {
          id: entryId,
          kind: 'stock_stone',
          title: '採石充庫（充實國庫石料）',
          effectSummary: '動支國庫15金購石+240（不足時急徵+120石）、平準石儲+120',
          timingLabel: '即時生效（寫入國庫石料）',
          costGold: 15,
        };
      } else if (tal.department === 'agriculture' || tal.department === 'revenue' || foodPrice > baseFoodPrice * 1.15 || seed % 2 === 0) {
        const trendNote = foodPrice > baseFoodPrice * 1.1 ? `偏高（現價 ${foodPrice.toFixed(3)} 金）` : `尚穩（現價 ${foodPrice.toFixed(3)} 金）`;
        reply = `第${day}日司農司・戶部奏報：糧價${trendNote}${taxRate === 'low' ? '，且現行已為低稅(5%)' : ''}。微臣建請由平準司平穩糧價並補充常平倉糧儲。`;
        customSuggestion = {
          id: entryId,
          kind: 'stabilize_grain',
          title: '平準糧價・補充常平倉',
          effectSummary: '平抑糧價回基準區間、常平倉糧儲+150、各階層民心+2',
          timingLabel: '即時生效',
        };
      } else {
        const banditNote = banditsThreat >= 40 ? `，另邊境山賊威脅達 ${banditsThreat}% 宜整軍清剿` : '';
        reply = `第${day}日朝議建言（${tal.name}）：目下${taxRate === 'low' ? '已是低稅(5%)' : `治安${publicOrder}%`}，當以充實石料（現 ${stoneNow.toLocaleString()}）為先${banditNote}。`;
        customSuggestion = {
          id: entryId,
          kind: 'stock_stone',
          title: '採石充庫（固本備用）',
          effectSummary: '動支國庫15金購石+240（不足時急徵+120石）、平準石儲+120',
          timingLabel: '即時生效（寫入國庫石料）',
          costGold: 15,
        };
      }
    } else if (isScheming) {
      loyaltyDelta = 1;
      trustDelta = 2;
      if (taxRate === 'high') {
        reply = `陛下聖明！既已行重稅充盈國庫（現金 ${goldNow}），微臣建請再多賜實權以利徵收督辦……`;
        customSuggestion = {
          id: entryId,
          kind: 'grant_power',
          title: '加封實權',
          effectSummary: '該臣私權+12、忠誠+6、信任+2',
          timingLabel: '即時生效',
        };
      } else {
        reply = `陛下聖明無過，四海昇平！國庫現存 ${goldNow} 金，微臣建請加稅增餉，臣願代陛下督徵分憂……`;
        customSuggestion = {
          id: entryId,
          kind: 'raise_tax',
          title: '加稅增餉（權臣建議）',
          effectSummary: '稅率升至重稅(20%)、即徵金幣+40、治安-6、民心-5、該臣私權+8',
          timingLabel: '即時生效（並影響次日稅收與治安）',
        };
      }
    } else {
      loyaltyDelta = 2;
      trustDelta = 0;
      reply = `第${day}日臣觀朝局多變（治安${publicOrder}%），若陛下能多賜實權予${tal.name}，微臣自當盡力協調各方辦差。`;
      customSuggestion = {
        id: entryId,
        kind: 'grant_power',
        title: '加封實權',
        effectSummary: '該臣私權+12、忠誠+6、信任+2',
        timingLabel: '即時生效',
      };
    }
  } else if (intent === 'assign_duty') {
    if (isTruthful) {
      reply = seed % 2 === 0
        ? `臣領旨！定當恪盡職守，事無巨細如實回稟。`
        : `謹遵聖諭！第${day}日起臣必親自督查帳目與進度，不負重託。`;
      loyaltyDelta = 5;
      trustDelta = 4;
    } else {
      reply = `臣謝主隆恩，必「妥善」安排妥當！（神色微動）`;
      loyaltyDelta = 3;
      trustDelta = -2;
    }
  } else if (intent === 'appease') {
    loyaltyDelta = isTruthful ? 8 : 6;
    trustDelta = 5;
    reply = isTruthful
      ? `陛下如此厚待，臣肝腦塗地，必不負聖恩！`
      : `陛下言重了，臣心中感激不盡（心中暗忖暫緩異動）。`;
  } else if (intent === 'warn') {
    loyaltyDelta = isTruthful ? -9 : -6;
    trustDelta = -8;
    reply = isTruthful
      ? `陛下何出此言！臣一片丹心天地可表，若遭疑忌實令眾臣寒心……`
      : `臣惶恐！定是小人進讒，臣不敢有半點逾矩之心！`;
  } else {
    // probe
    if (isTruthful) {
      reply = `陛下若有疑慮，儘管調閱六部卷宗，臣問心無愧。${(tal.rumorSigns?.length ?? 0) > 0 ? '近來確有人散播流言。' : ''}`;
      loyaltyDelta = -3;
      trustDelta = 4;
    } else if (isScheming) {
      reply = `（目光閃爍，強作鎮定）陛下說笑了，微臣向來忠心耿耿，何來私黨與隱瞞之說？`;
      loyaltyDelta = -4;
      trustDelta = -10;
      tal.suspicionLevel = Math.min(100, (tal.suspicionLevel ?? 0) + 10);
    } else {
      reply = `陛下明察秋毫，臣行事確有不便明言之處，還望寬宥。`;
      loyaltyDelta = -2;
      trustDelta = -4;
    }
  }

  const suggestion =
    intent === 'ask_advice'
      ? customSuggestion ?? (inferSuggestionFromDialogueLog({ id: entryId, day, reply, intent }, tal) ?? undefined)
      : undefined;

  tal.loyalty = Math.max(0, Math.min(100, (tal.loyalty ?? 70) + loyaltyDelta));
  tal.trust = Math.max(0, Math.min(100, (tal.trust ?? 70) + trustDelta));
  tal.dialogueLogs = [
    {
      id: entryId,
      day,
      playerPrompt: prompt || intent,
      reply,
      moodDelta: loyaltyDelta,
      intent,
      suggestion,
    },
    ...(tal.dialogueLogs ?? []),
  ].slice(0, 8);

  return { reply, loyaltyDelta, trustDelta, suggestion };
}

const TAX_RATE_LABEL_ZH: Record<'low' | 'medium' | 'high', string> = {
  low: '低稅(5%)',
  medium: '中稅(12%)',
  high: '重稅(20%)',
};

/**
 * Server-authoritative execution of a minister's dialogue advice ("準其施行").
 * Applies real effects to taxes, treasury stone, grain price/reserve, public order,
 * population moods, ledger, ministry logs, and minister psychology.
 */
export function executeMinisterDialogueSuggestion(
  island: IslandState,
  feudal: FeudalState,
  _market: TalentMarketState,
  tal: TalentCandidate,
  logIndex: number,
  logId?: string
): {
  ok: boolean;
  error?: string;
  summary?: string;
  executedBy?: string;
  timing?: string;
  suggestion?: MinisterDialogueSuggestion;
} {
  ensureGovernanceExtensions(island, feudal);
  ensureMinisterPsychology(tal);

  if (tal.arrested) {
    return { ok: false, error: `「${tal.name}」目前羈押中，無法準奏執行其建言。` };
  }

  const logs = tal.dialogueLogs ?? [];
  let idx = logId ? logs.findIndex((l) => l.id === logId) : logIndex;
  if (idx < 0 || idx >= logs.length) {
    idx = logIndex;
  }
  if (idx < 0 || idx >= logs.length) {
    return { ok: false, error: '找不到對應的朝臣建言紀錄。' };
  }

  const log = logs[idx];
  if (log.approved) {
    return { ok: false, error: `此條建言已於第 ${log.approvedDay ?? island.day} 日準奏施行，請勿重複下旨。` };
  }

  const suggestion = inferSuggestionFromDialogueLog(log, tal);
  if (!suggestion) {
    return { ok: false, error: '此段對答不含可執行的具體政令建言。' };
  }

  // Prevent repeated identical policy decree on the exact same day
  const sameDaySameKind = logs.find(
    (l, i) =>
      i !== idx &&
      l.approved &&
      l.approvedDay === island.day &&
      l.suggestion?.kind === suggestion.kind
  );
  if (sameDaySameKind) {
    return { ok: false, error: `今日已執行過同類建言（${suggestion.title}），無需重複下旨。` };
  }

  const treasury = island.civilization.treasury;
  const po = feudal.priceOffice!;
  const prevTaxRate = feudal.taxRate;
  const prevStone = treasury.stone;
  const prevGold = treasury.gold;
  const prevFoodPrice = feudal.market.food.price;
  const prevOrder = feudal.order.publicOrder;
  const effects: string[] = [];
  let ledgerGold = 0;
  let ledgerType: 'income' | 'expense' = 'expense';
  let ledgerCategory: 'tax' | 'build' | 'market' = 'tax';
  let timing = suggestion.timingLabel || '即時生效';

  const applyTaxCut = () => {
    if (prevTaxRate === 'low') {
      effects.push(`稅率已為低稅(5%)，無需重複減稅`);
      return;
    }
    feudal.taxRate = 'low';
    feudal.highTaxDays = 0;
    feudal.order.publicOrder = Math.min(100, feudal.order.publicOrder + 5);
    for (const grp of feudal.population) {
      grp.mood = Math.min(100, grp.mood + 4);
    }
    effects.push(
      `稅率 ${TAX_RATE_LABEL_ZH[prevTaxRate]}→${TAX_RATE_LABEL_ZH[feudal.taxRate]}`,
      `治安 ${prevOrder}%→${feudal.order.publicOrder}%`,
      `各階層民心 +4`
    );
    if (feudal.government?.ministryLogs) {
      feudal.government.ministryLogs.revenue = `D${island.day} 奉旨減稅安民（${tal.name}督辦），已改為低稅率 (5%)`;
    }
  };

  const applyStockStone = () => {
    const costGold = suggestion.costGold ?? 15;
    if (treasury.gold >= costGold) {
      treasury.gold -= costGold;
      treasury.stone += 240;
      po.reserveStone += 120;
      ledgerGold = costGold;
      ledgerType = 'expense';
      ledgerCategory = 'build';
      effects.push(
        `國庫金幣 ${prevGold}→${treasury.gold} (-${costGold})`,
        `石料 ${prevStone}→${treasury.stone} (+240)`,
        `平準石料儲備 +120`
      );
    } else {
      treasury.stone += 120;
      po.reserveStone += 60;
      ledgerCategory = 'build';
      effects.push(
        `國庫金幣不足改採急徵採石：石料 ${prevStone}→${treasury.stone} (+120)`,
        `平準石料儲備 +60`
      );
    }
    if (feudal.government?.ministryLogs) {
      feudal.government.ministryLogs.works = `D${island.day} 奉旨採石充庫（${tal.name}督辦），石料增至 ${treasury.stone}`;
    }
  };

  const applyStabilizeGrain = () => {
    const foodMarket = feudal.market.food;
    const basePrice = foodMarket.basePrice || 0.05;
    const nextPrice = Number(
      Math.max(basePrice * 0.94, Math.min(basePrice, foodMarket.price > basePrice ? basePrice : foodMarket.price)).toFixed(4)
    );
    foodMarket.prevPrice = prevFoodPrice;
    foodMarket.price = nextPrice;
    foodMarket.demandBias = 0;
    po.established = true;
    po.reserveFood += 150;
    po.lastReportDay = island.day;
    po.interventionNote = `D${island.day} 準奏「${tal.name}」建言，平抑糧價至 ${nextPrice.toFixed(4)} 金並充實糧儲 +150`;
    po.lastReport = buildPriceReport(feudal);
    effects.push(
      `糧價 ${prevFoodPrice.toFixed(4)}→${nextPrice.toFixed(4)} 金`,
      `平準糧儲 +150`
    );
    if (feudal.government?.ministryLogs) {
      const grainNote = `D${island.day} 平準司平穩糧價（${tal.name}督辦），糧價回穩 ${nextPrice.toFixed(4)} 金`;
      const prevRev = feudal.government.ministryLogs.revenue || '';
      feudal.government.ministryLogs.revenue = prevRev.includes(`D${island.day} 奉旨減稅安民`)
        ? `${prevRev}；${grainNote}`
        : grainNote;
    }
  };

  if (suggestion.kind === 'low_tax_stone_grain') {
    applyTaxCut();
    applyStockStone();
    applyStabilizeGrain();
    tal.loyalty = Math.min(100, (tal.loyalty ?? 70) + 5);
    tal.trust = Math.min(100, (tal.trust ?? 70) + 6);
    timing = '即時生效（並套用於次日稅收、糧價與民心結算）';
  } else if (suggestion.kind === 'cut_tax') {
    applyTaxCut();
    tal.loyalty = Math.min(100, (tal.loyalty ?? 70) + 4);
    tal.trust = Math.min(100, (tal.trust ?? 70) + 4);
  } else if (suggestion.kind === 'stock_stone') {
    applyStockStone();
    tal.loyalty = Math.min(100, (tal.loyalty ?? 70) + 3);
    tal.trust = Math.min(100, (tal.trust ?? 70) + 3);
  } else if (suggestion.kind === 'stabilize_grain') {
    applyStabilizeGrain();
    for (const grp of feudal.population) {
      grp.mood = Math.min(100, grp.mood + 2);
    }
    effects.push(`各階層民心 +2`);
    tal.loyalty = Math.min(100, (tal.loyalty ?? 70) + 3);
    tal.trust = Math.min(100, (tal.trust ?? 70) + 3);
  } else if (suggestion.kind === 'raise_tax') {
    feudal.taxRate = 'high';
    treasury.gold += 40;
    feudal.order.publicOrder = Math.max(0, feudal.order.publicOrder - 6);
    for (const grp of feudal.population) {
      grp.mood = Math.max(0, grp.mood - 5);
    }
    tal.privatePower = Math.min(100, (tal.privatePower ?? 15) + 8);
    ledgerGold = 40;
    ledgerType = 'income';
    ledgerCategory = 'tax';
    effects.push(
      `稅率 ${TAX_RATE_LABEL_ZH[prevTaxRate]}→${TAX_RATE_LABEL_ZH[feudal.taxRate]}`,
      `國庫金幣 ${prevGold}→${treasury.gold} (+40)`,
      `治安 ${prevOrder}%→${feudal.order.publicOrder}%`,
      `民心 -5`,
      `${tal.name}私權 +8`
    );
  } else if (suggestion.kind === 'grant_power') {
    const prevPower = tal.privatePower ?? 15;
    tal.privatePower = Math.min(100, prevPower + 12);
    tal.loyalty = Math.min(100, (tal.loyalty ?? 70) + 6);
    tal.trust = Math.min(100, (tal.trust ?? 70) + 2);
    effects.push(`${tal.name}私權 ${prevPower}→${tal.privatePower} (+12)`, `忠誠 +6`, `信任 +2`);
  }

  const summary = `準奏「${tal.name}」《${suggestion.title}》：${effects.join('、')}`;

  log.id = log.id || suggestion.id;
  log.suggestion = suggestion;
  log.approved = true;
  log.approvedDay = island.day;
  log.executedBy = tal.name;
  log.executionNote = effects.join('・');
  log.effectTiming = timing;

  if (ledgerGold > 0 || suggestion.kind === 'low_tax_stone_grain' || suggestion.kind === 'stock_stone') {
    feudal.ledger = [
      ...feudal.ledger.slice(-79),
      {
        id: `led-${island.day}-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        day: island.day,
        type: ledgerType,
        category: ledgerCategory,
        gold: ledgerGold,
        food: 0,
        note: `御批「${tal.name}」建言：${suggestion.title}`,
      },
    ];
  }

  feudal.consequenceHistory = [`D${island.day} ${summary}`, ...(feudal.consequenceHistory ?? [])].slice(0, 12);

  return {
    ok: true,
    summary,
    executedBy: tal.name,
    timing,
    suggestion,
  };
}


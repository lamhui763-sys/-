/**
 * Asset Manager for Castaway Isle
 * Loads and caches SVG sprites from src/assets/ for characters, buildings, and terrain.
 */

import emperorSvg from '../assets/characters/emperor.svg';
import royalGuardSvg from '../assets/characters/royal_guard.svg';
import farmerSvg from '../assets/characters/farmer.svg';
import merchantSvg from '../assets/characters/merchant.svg';
import soldierSvg from '../assets/characters/soldier.svg';
import civilianSvg from '../assets/characters/civilian.svg';

import tiledHouseSvg from '../assets/buildings/tiled_house.svg';
import officialMansionSvg from '../assets/buildings/official_mansion.svg';
import imperialPalaceSvg from '../assets/buildings/imperial_palace.svg';
import cityWallSvg from '../assets/buildings/city_wall.svg';
import cityGateSvg from '../assets/buildings/city_gate.svg';
import barracksSvg from '../assets/buildings/barracks.svg';
import fortressSvg from '../assets/buildings/fortress.svg';
import marketBazaarSvg from '../assets/buildings/market_bazaar.svg';
import farmlandSvg from '../assets/buildings/farmland.svg';
import pigFarmSvg from '../assets/buildings/pig_farm.svg';
import chickenCoopSvg from '../assets/buildings/chicken_coop.svg';

import mountainSvg from '../assets/terrain/mountain.svg';
import hillsSvg from '../assets/terrain/hills.svg';
import riverSvg from '../assets/terrain/river.svg';
import canalSvg from '../assets/terrain/canal.svg';
import stoneBridgeSvg from '../assets/terrain/stone_bridge.svg';

export type CharacterAssetId =
  | 'emperor'
  | 'royal_guard'
  | 'farmer'
  | 'merchant'
  | 'soldier'
  | 'civilian';

export type BuildingAssetId =
  | 'tiled_house'
  | 'official_mansion'
  | 'imperial_palace'
  | 'city_wall'
  | 'city_gate'
  | 'barracks'
  | 'fortress'
  | 'market_bazaar'
  | 'farmland'
  | 'pig_farm'
  | 'chicken_coop';

export type TerrainAssetId = 'mountain' | 'hills' | 'river' | 'canal' | 'stone_bridge';

export type AssetId = CharacterAssetId | BuildingAssetId | TerrainAssetId;

export const ASSET_URLS: Record<AssetId, string> = {
  // Characters
  emperor: emperorSvg,
  royal_guard: royalGuardSvg,
  farmer: farmerSvg,
  merchant: merchantSvg,
  soldier: soldierSvg,
  civilian: civilianSvg,

  // Buildings
  tiled_house: tiledHouseSvg,
  official_mansion: officialMansionSvg,
  imperial_palace: imperialPalaceSvg,
  city_wall: cityWallSvg,
  city_gate: cityGateSvg,
  barracks: barracksSvg,
  fortress: fortressSvg,
  market_bazaar: marketBazaarSvg,
  farmland: farmlandSvg,
  pig_farm: pigFarmSvg,
  chicken_coop: chickenCoopSvg,

  // Terrain
  mountain: mountainSvg,
  hills: hillsSvg,
  river: riverSvg,
  canal: canalSvg,
  stone_bridge: stoneBridgeSvg,
};

class AssetManager {
  private cache = new Map<AssetId, HTMLImageElement>();
  private loadedSet = new Set<AssetId>();
  private isPreloaded = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.preload();
    }
  }

  public preload(): void {
    if (this.isPreloaded || typeof window === 'undefined') return;
    this.isPreloaded = true;

    for (const [id, url] of Object.entries(ASSET_URLS) as Array<[AssetId, string]>) {
      const img = new Image();
      img.onload = () => {
        this.loadedSet.add(id);
      };
      img.onerror = () => {
        console.warn(`[AssetManager] Failed to load SVG asset: ${id} from ${url}`);
      };
      img.src = url;
      this.cache.set(id, img);
    }
  }

  public get(id: AssetId): HTMLImageElement | null {
    const img = this.cache.get(id);
    if (!img) return null;
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  public isLoaded(id: AssetId): boolean {
    const img = this.cache.get(id);
    return Boolean(img && img.complete && img.naturalWidth > 0);
  }

  /**
   * Draws an SVG asset centered at (x, y) with the specified width and height.
   * If not yet fully loaded, returns false so callers can draw fallback vector graphics.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    id: AssetId,
    x: number,
    y: number,
    width: number,
    height: number,
    anchorX = 0.5,
    anchorY = 0.5
  ): boolean {
    const img = this.get(id);
    if (!img) return false;

    const dx = x - width * anchorX;
    const dy = y - height * anchorY;
    ctx.drawImage(img, dx, dy, width, height);
    return true;
  }
}

export const assetManager = new AssetManager();

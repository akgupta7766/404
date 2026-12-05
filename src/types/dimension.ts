export type AnimationIntensity = 'high' | 'medium' | 'low';

export interface DimensionSector {
  id: string;
  code: string;
  name: string;
  locationLabel: string;
  headline: string;
  description: string;
  coreColorHex: number;
  armPrimaryHex: number;
  armSecondaryHex: number;
  rimLightHex: number;
  rotationSpeed: number;
}

export interface LostDimensionConfig {
  brandName: string;
  homeUrl: string;
  secondaryUrl: string;
  locationLabel: string;
  headline: string;
  description: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  defaultTheme: 'dark' | 'light';
  animationIntensity: AnimationIntensity;
  enableSound: boolean;
  skipIntro: boolean;
}

export interface DimensionSceneAPI {
  setTheme: (dark: boolean) => void;
  skipIntro: () => void;
  replayIntro: () => void;
  setPortalBoost: (val: number) => void;
  triggerWarp: () => void;
  resetWarp: () => void;
  applySector: (sector: DimensionSector) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
}

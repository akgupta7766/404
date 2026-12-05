import type { DimensionSector, LostDimensionConfig } from '../types/dimension';

export const DEFAULT_CONFIG: LostDimensionConfig = {
  brandName: 'BRAND',
  homeUrl: '/',
  secondaryUrl: '/explore',
  locationLabel: 'SYSTEM LOCATION: UNKNOWN',
  headline: "YOU WEREN'T SUPPOSED TO BE HERE.",
  description:
    "Somewhere between reality and the digital unknown, this destination disappeared. The page you're looking for could not be found.",
  primaryCtaLabel: 'RETURN TO REALITY',
  secondaryCtaLabel: 'EXPLORE THE UNKNOWN',
  defaultTheme: 'dark',
  animationIntensity: 'high',
  enableSound: false,
  skipIntro: false,
};

export const DIMENSION_SECTORS: DimensionSector[] = [
  {
    id: '404-null',
    code: 'DIMENSION // 404-NULL',
    name: 'Origin Void',
    locationLabel: 'SYSTEM LOCATION: UNKNOWN',
    headline: "YOU WEREN'T SUPPOSED TO BE HERE.",
    description:
      "Somewhere between reality and the digital unknown, this destination disappeared. The page you're looking for could not be found.",
    coreColorHex: 0xfffdf7,
    armPrimaryHex: 0xe5c188,
    armSecondaryHex: 0x9bb8f0,
    rimLightHex: 0xb6c7ed,
    rotationSpeed: 0.04,
  },
  {
    id: 'solis-aurora',
    code: 'SECTOR // 7G-SOLIS',
    name: 'Champagne Nebula',
    locationLabel: 'SYSTEM LOCATION: SECTOR 7G-SOLIS',
    headline: 'DRIFTING BEYOND THE GOLDEN HORIZON.',
    description:
      'An uncharted solar remnant where shattered hull fragments orbit a warm champagne-gold spiral.',
    coreColorHex: 0xfff3d6,
    armPrimaryHex: 0xc5a46d,
    armSecondaryHex: 0xf4e0c3,
    rimLightHex: 0xe5c188,
    rotationSpeed: 0.065,
  },
  {
    id: 'cobalt-rift',
    code: 'SECTOR // 09-RIFT',
    name: 'Cobalt Singularity',
    locationLabel: 'SYSTEM LOCATION: COBALT RIFT',
    headline: 'SIGNALS FADE AT THE EVENT HORIZON.',
    description:
      'Deep astral luminescence pulls stray coordinates toward a slow-spinning sapphire core.',
    coreColorHex: 0xeef4ff,
    armPrimaryHex: 0x98a9ce,
    armSecondaryHex: 0x4e5e80,
    rimLightHex: 0xb6c7ed,
    rotationSpeed: 0.055,
  },
  {
    id: 'amber-relic',
    code: 'SECTOR // 12-RELIC',
    name: 'Brushed Meridian',
    locationLabel: 'SYSTEM LOCATION: MERIDIAN DRIFT',
    headline: 'A SILENT MONOLITH IN ZERO GRAVITY.',
    description:
      'Suspended between archived routes and forgotten directories, only the 404 beacon remains.',
    coreColorHex: 0xf7efe8,
    armPrimaryHex: 0xb8b5b0,
    armSecondaryHex: 0xc5a46d,
    rimLightHex: 0xd7c4a8,
    rotationSpeed: 0.025,
  },
];

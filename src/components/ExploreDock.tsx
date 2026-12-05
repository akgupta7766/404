import { DIMENSION_SECTORS } from '../data/sectors';
import type { AnimationIntensity, DimensionSector } from '../types/dimension';

interface ExploreDockProps {
  activeSector: DimensionSector;
  intensity: AnimationIntensity;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectSector: (sector: DimensionSector) => void;
  onChangeIntensity: (intensity: AnimationIntensity) => void;
  onExitExplore: () => void;
}

const INTENSITIES: { value: AnimationIntensity; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Med' },
  { value: 'low', label: 'Low' },
];

export function ExploreDock({
  activeSector,
  intensity,
  collapsed,
  onToggleCollapse,
  onSelectSector,
  onChangeIntensity,
  onExitExplore,
}: ExploreDockProps) {
  return (
    <aside
      aria-label="Dimension Explorer Controls"
      className="fixed bottom-4 sm:bottom-6 left-1/2 z-30 w-[min(940px,calc(100vw-24px))] pointer-events-auto transition-transform duration-surface-enter ease-surface-enter"
      style={{
        transform: collapsed
          ? 'translate(-50%, calc(100% - 44px))'
          : 'translate(-50%, 0)',
      }}
    >
      {/* Centered Collapse / Expand Pill */}
      <div className="flex justify-center mb-1.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="inline-flex items-center justify-center gap-1.5 h-8 px-4 rounded-full border border-light-outline-variant bg-light-surface-container-lowest/95 text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container-low/95 dark:text-dark-on-surface-variant font-mono text-label-sm uppercase transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-md"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            {collapsed ? 'expand_less' : 'expand_more'}
          </span>
          <span>{collapsed ? 'Show Explorer' : 'Hide Explorer'}</span>
        </button>
      </div>

      {/* Aligned Control Surface */}
      <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest/95 dark:border-dark-outline-variant dark:bg-dark-surface-container-low/95 px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4">
          {/* Cosmic Sector Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-mono text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap shrink-0">
              Sectors
            </span>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
              {DIMENSION_SECTORS.map((sector) => {
                const isSelected = sector.id === activeSector.id;
                return (
                  <button
                    key={sector.id}
                    type="button"
                    onClick={() => onSelectSector(sector)}
                    className={`inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-full font-label text-label-sm uppercase transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold ${
                      isSelected
                        ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                        : 'border border-light-outline-variant/80 text-light-on-surface-variant hover:text-light-on-surface dark:border-dark-outline-variant/80 dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface'
                    }`}
                  >
                    {sector.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden lg:block w-px h-7 bg-light-outline-variant/50 dark:bg-dark-outline-variant/50 shrink-0"
          />

          {/* Particle Density & Close Action */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap shrink-0">
                Density
              </span>
              <div className="inline-flex items-center gap-1 p-1 rounded-full border border-light-outline-variant/80 dark:border-dark-outline-variant/80">
                {INTENSITIES.map((item) => {
                  const active = intensity === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onChangeIntensity(item.value)}
                      className={`inline-flex items-center justify-center min-h-[32px] px-3 rounded-full font-label text-label-sm uppercase transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold ${
                        active
                          ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={onExitExplore}
              aria-label="Exit Explorer"
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-3.5 rounded-full border border-light-outline-variant text-light-on-surface dark:border-dark-outline-variant dark:text-dark-on-surface font-label text-label-sm uppercase transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
              <span>Exit</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

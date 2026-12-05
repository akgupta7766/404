import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DimensionCanvas } from './components/DimensionCanvas';
import { ExploreDock } from './components/ExploreDock';
import { DEFAULT_CONFIG, DIMENSION_SECTORS } from './data/sectors';
import type { AnimationIntensity, DimensionSceneAPI, DimensionSector } from './types/dimension';
import { AtmosphericAudioEngine } from './utils/audioEngine';

function getInitialTheme(): boolean {
  const defaultDark = DEFAULT_CONFIG.defaultTheme === 'dark';
  try {
    const saved = window.localStorage.getItem('lost_dimension_theme');
    if (saved === 'dark' || saved === 'light') {
      return saved === 'dark';
    }
  } catch {
    // Ignore storage access errors
  }
  return defaultDark;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(getInitialTheme);
  const [soundActive, setSoundActive] = useState<boolean>(DEFAULT_CONFIG.enableSound);
  const [storyVisible, setStoryVisible] = useState<boolean>(DEFAULT_CONFIG.skipIntro);
  const [warpActive, setWarpActive] = useState<boolean>(false);
  const [warpMessage, setWarpMessage] = useState<string>('INITIATING RETURN SEQUENCE...');
  const [exploreMode, setExploreMode] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [activeSector, setActiveSector] = useState<DimensionSector>(DIMENSION_SECTORS[0]);
  const [intensity, setIntensity] = useState<AnimationIntensity>(DEFAULT_CONFIG.animationIntensity);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const hasFinePointer = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(pointer: fine)').matches;
  }, []);

  const sceneApiRef = useRef<DimensionSceneAPI | null>(null);
  const blastOverlayRef = useRef<HTMLDivElement | null>(null);
  const audioEngineRef = useRef<AtmosphericAudioEngine | null>(null);
  const warpTimeoutRef = useRef<number | null>(null);

  if (!audioEngineRef.current) {
    audioEngineRef.current = new AtmosphericAudioEngine();
  }

  // Sync HTML dark class & localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('lost_dimension_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
    sceneApiRef.current?.setTheme(isDark);
  }, [isDark]);

  // Cleanup audio & timers on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      if (warpTimeoutRef.current !== null) {
        window.clearTimeout(warpTimeoutRef.current);
      }
      engine?.dispose();
    };
  }, []);

  const handleSceneReady = useCallback((api: DimensionSceneAPI | null) => {
    sceneApiRef.current = api;
  }, []);

  const handleIntroComplete = useCallback(() => {
    setStoryVisible(true);
  }, []);

  const handleIntroStart = useCallback(() => {
    setStoryVisible(false);
  }, []);

  const handleToggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleToggleSound = () => {
    setSoundActive((prev) => {
      const next = !prev;
      audioEngineRef.current?.setEnabled(next);
      return next;
    });
  };

  const handleSkipIntro = () => {
    if (sceneApiRef.current) {
      sceneApiRef.current.skipIntro();
    } else {
      setStoryVisible(true);
    }
  };

  const handleReplayIntro = () => {
    setExploreMode(false);
    setActiveSector(DIMENSION_SECTORS[0]);
    sceneApiRef.current?.applySector(DIMENSION_SECTORS[0]);
    sceneApiRef.current?.replayIntro();
  };

  const handlePortalBoost = (val: number) => {
    sceneApiRef.current?.setPortalBoost(val);
  };

  const handleMagneticMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion || !hasFinePointer) return;
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.14;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.18;
    target.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };

  const handleMagneticLeave = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.style.transform = 'translate3d(0, 0, 0)';
    handlePortalBoost(0);
  };

  const triggerWarpSequence = (message: string, onAfterWarp: () => void) => {
    if (prefersReducedMotion) {
      onAfterWarp();
      return;
    }

    if (warpTimeoutRef.current !== null) {
      window.clearTimeout(warpTimeoutRef.current);
    }

    audioEngineRef.current?.playWarpPulse();
    sceneApiRef.current?.triggerWarp();
    setWarpMessage(message);
    setWarpActive(true);

    warpTimeoutRef.current = window.setTimeout(() => {
      setWarpActive(false);
      onAfterWarp();
    }, 900);
  };

  const handleReturnToReality = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    triggerWarpSequence('RETURNING TO REALITY...', () => {
      setExploreMode(false);
      setActiveSector(DIMENSION_SECTORS[0]);
      sceneApiRef.current?.applySector(DIMENSION_SECTORS[0]);
      sceneApiRef.current?.replayIntro();
    });
  };

  const handleExploreUnknown = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    triggerWarpSequence('OPENING PORTAL TO THE UNKNOWN...', () => {
      sceneApiRef.current?.resetWarp();
      setExploreMode(true);
      setDockCollapsed(false);
      const nextSector =
        activeSector.id === DIMENSION_SECTORS[0].id ? DIMENSION_SECTORS[1] : activeSector;
      setActiveSector(nextSector);
      sceneApiRef.current?.applySector(nextSector);
    });
  };

  const handleSelectSector = (sector: DimensionSector) => {
    setActiveSector(sector);
    sceneApiRef.current?.applySector(sector);
  };

  const handleChangeIntensity = (nextIntensity: AnimationIntensity) => {
    setIntensity(nextIntensity);
    sceneApiRef.current?.setAnimationIntensity(nextIntensity);
  };

  const handleExitExplore = () => {
    setExploreMode(false);
    setActiveSector(DIMENSION_SECTORS[0]);
    sceneApiRef.current?.applySector(DIMENSION_SECTORS[0]);
  };

  return (
    <div className="min-h-dvh md:h-dvh md:overflow-hidden bg-light-surface text-light-on-surface dark:bg-dark-surface dark:text-dark-on-surface font-body antialiased transition-colors duration-theme-transition ease-theme-transition selection:bg-champagne-gold selection:text-light-on-primary">
      <div className="relative min-h-dvh md:h-dvh w-full overflow-hidden flex flex-col justify-between">
        {/* Full-Viewport Interactive 3D Canvas Stage */}
        <DimensionCanvas
          isDark={isDark}
          skipIntroInitial={DEFAULT_CONFIG.skipIntro}
          animationIntensity={intensity}
          prefersReducedMotion={prefersReducedMotion}
          blastOverlayRef={blastOverlayRef}
          onIntroComplete={handleIntroComplete}
          onIntroStart={handleIntroStart}
          onSceneReady={handleSceneReady}
        />

        {/* Blinding White Blast Overlay */}
        <div
          ref={blastOverlayRef}
          id="blast-overlay"
          className="blast-overlay fixed inset-0 z-40 pointer-events-none bg-white opacity-0"
          aria-hidden="true"
        />

        {/* Warp Transition Overlay */}
        <div
          id="warp-overlay"
          className={`warp-overlay fixed inset-0 z-50 bg-light-surface dark:bg-dark-surface flex items-center justify-center px-6 text-center ${
            warpActive ? 'active' : ''
          }`}
          aria-hidden={!warpActive}
        >
          <p
            id="warp-status"
            className="font-mono text-label-sm uppercase tracking-widest text-light-primary dark:text-dark-primary"
          >
            {warpMessage}
          </p>
        </div>

        {/* Top Navigation Bar */}
        <header
          id="hud-header"
          className={`relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-gutter-lg md:px-gutter-xl pt-4 sm:pt-5 md:pt-6 shrink-0 ${
            storyVisible ? 'story-visible' : 'story-hidden'
          }`}
        >
          <nav aria-label="Primary" className="flex items-center justify-between gap-3 sm:gap-gutter-md">
            {/* Configurable Brand Identity */}
            <a
              id="brand-link"
              href={DEFAULT_CONFIG.homeUrl}
              onClick={handleReturnToReality}
              className="inline-flex items-center gap-gutter-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne-gold rounded-sm whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low shadow-xs dark:shadow-none"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 text-light-primary dark:text-dark-primary"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <circle cx="12" cy="12" r="8" />
                  <polygon points="12,5 16,12 12,19 8,12" />
                </svg>
              </span>
              <span
                id="brand-name"
                className="font-label text-label-lg uppercase tracking-widest text-light-on-surface dark:text-dark-on-surface"
              >
                {DEFAULT_CONFIG.brandName}
              </span>
            </a>

            {/* Utility Controls: Replay Intro, Sound, Theme */}
            <div className="flex items-center gap-2 sm:gap-gutter-sm shrink-0">
              <button
                id="replay-intro"
                type="button"
                aria-label="Replay intro sequence"
                onClick={handleReplayIntro}
                className="inline-flex items-center justify-center gap-gutter-xs h-10 px-3 sm:px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest/95 text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface-variant font-label text-label-sm uppercase transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-xs dark:shadow-none"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  replay
                </span>
                <span className="hidden md:inline">Replay</span>
              </button>

              {/* Atmospheric Sound Toggle */}
              <button
                id="sound-toggle"
                type="button"
                aria-label={soundActive ? 'Disable atmospheric sound' : 'Enable atmospheric sound'}
                aria-pressed={soundActive}
                onClick={handleToggleSound}
                className="inline-flex items-center justify-center gap-gutter-xs h-10 px-3 sm:px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest/95 text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-xs dark:shadow-none"
              >
                <span
                  id="sound-icon"
                  className="material-symbols-outlined text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  aria-hidden="true"
                >
                  {soundActive ? 'volume_up' : 'volume_off'}
                </span>
                <span
                  id="sound-label"
                  className="font-label text-label-sm uppercase hidden md:inline text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Sound
                </span>
              </button>

              {/* Theme Switcher */}
              <button
                id="theme-toggle"
                type="button"
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-pressed={isDark}
                onClick={handleToggleTheme}
                className="inline-flex items-center justify-center gap-gutter-xs h-10 px-3 sm:px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest/95 text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-xs dark:shadow-none"
              >
                <span
                  id="theme-icon"
                  className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  {isDark ? 'light_mode' : 'dark_mode'}
                </span>
                <span
                  id="theme-label"
                  className="font-label text-label-sm uppercase hidden md:inline text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  {isDark ? 'Light' : 'Dark'}
                </span>
              </button>
            </div>
          </nav>
        </header>

        {/* Skip Intro Floating Control (visible during opening sequence) */}
        {!storyVisible && (
          <div id="skip-intro-wrap" className="fixed bottom-5 right-5 sm:bottom-gutter-xl sm:right-gutter-xl z-30">
            <button
              id="skip-intro-btn"
              type="button"
              onClick={handleSkipIntro}
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-5 sm:px-gutter-lg py-gutter-sm rounded-full border border-light-outline-variant bg-light-surface-container-lowest/95 text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface font-mono text-label-sm uppercase transition-transform duration-state-change hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-sm dark:shadow-none"
            >
              <span>Skip Intro</span>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                fast_forward
              </span>
            </button>
          </div>
        )}

        {/* Main Story Overlay Stage — fluid spacer ensures zero vertical scroll on PC displays */}
        <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-end items-center w-full max-w-6xl mx-auto px-4 sm:px-gutter-lg md:px-gutter-xl pb-4 sm:pb-5 md:pb-6 pt-2 pointer-events-none">
          {/* Fluid upper stage reserved for the 3D Milky Way & 404 Monolith */}
          <div className="flex-1 min-h-[140px] sm:min-h-[180px] md:min-h-[150px]" aria-hidden="true" />

          {/* Story Reveal Block */}
          <section
            id="story-panel"
            aria-label="404 Story Reveal"
            className={`w-full max-w-2xl mx-auto text-center flex flex-col items-center gap-2.5 sm:gap-3 transition-all duration-state-change shrink-0 ${
              storyVisible ? 'story-visible' : 'story-hidden'
            } ${
              exploreMode
                ? dockCollapsed
                  ? 'pb-12 sm:pb-14'
                  : 'pb-48 sm:pb-40 lg:pb-24'
                : ''
            }`}
          >
            {/* Telemetry Location Pill */}
            <div className="inline-flex items-center gap-gutter-sm px-3.5 sm:px-gutter-md py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/90 shadow-xs dark:shadow-none">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-champagne-gold shrink-0" />
              <span
                id="location-label"
                className="font-mono text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-[260px] sm:max-w-none"
              >
                {activeSector.locationLabel}
              </span>
            </div>

            {/* Theme-Matched Display Headline */}
            <h1
              id="hero-headline"
              className="theme-headline font-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] md:text-[clamp(2.25rem,3.9vw,3.25rem)] md:leading-[1.08] text-light-on-surface dark:text-dark-on-surface text-balance"
            >
              {activeSector.headline}
            </h1>

            {/* Supporting Message */}
            <p
              id="hero-description"
              className="theme-body font-body text-[14px] leading-[22px] sm:text-[15px] sm:leading-[24px] md:text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-xl text-pretty px-1"
            >
              {activeSector.description}
            </p>

            {/* Primary & Secondary Cinematic CTAs */}
            {!exploreMode && (
              <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2.5 sm:gap-gutter-md pt-1 w-full sm:w-auto">
                <a
                  id="primary-cta"
                  href={DEFAULT_CONFIG.homeUrl}
                  onClick={handleReturnToReality}
                  onMouseEnter={() => handlePortalBoost(1)}
                  onMouseMove={handleMagneticMove}
                  onMouseLeave={handleMagneticLeave}
                  className="magnetic-btn portal-boost btn-sweep inline-flex items-center justify-center gap-gutter-sm min-h-[44px] sm:min-h-[46px] w-full sm:w-auto px-6 sm:px-7 py-2.5 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-label text-label-lg transition-transform duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-sm dark:shadow-none"
                >
                  <span id="primary-cta-label">{DEFAULT_CONFIG.primaryCtaLabel}</span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    east
                  </span>
                </a>

                <a
                  id="secondary-cta"
                  href={DEFAULT_CONFIG.secondaryUrl}
                  onClick={handleExploreUnknown}
                  onMouseEnter={() => handlePortalBoost(1)}
                  onMouseMove={handleMagneticMove}
                  onMouseLeave={handleMagneticLeave}
                  className="magnetic-btn portal-boost btn-sweep inline-flex items-center justify-center gap-gutter-sm min-h-[44px] sm:min-h-[46px] w-full sm:w-auto px-6 sm:px-7 py-2.5 rounded-full border border-light-outline-variant text-light-on-surface bg-light-surface-container-lowest/95 dark:border-dark-outline-variant dark:text-dark-on-surface dark:bg-dark-surface-container-low/90 font-label text-label-lg transition-transform duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne-gold whitespace-nowrap shrink-0 shadow-xs dark:shadow-none"
                >
                  <span id="secondary-cta-label">{DEFAULT_CONFIG.secondaryCtaLabel}</span>
                </a>
              </div>
            )}
          </section>
        </main>

        {/* Minimal Telemetry Footer (hidden while ExploreDock occupies the bottom bar) */}
        {!exploreMode && (
          <footer
            id="hud-footer"
            className={`relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-gutter-lg md:px-gutter-xl pb-4 sm:pb-5 shrink-0 ${
              storyVisible ? 'story-visible' : 'story-hidden'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-between gap-1 sm:gap-gutter-md border-t border-light-outline-variant/50 dark:border-dark-outline-variant/40 pt-2.5 sm:pt-3 text-center sm:text-left">
              <span className="font-mono text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {activeSector.code}
              </span>
              <span className="font-mono text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                MOVE CURSOR TO SHIFT PERSPECTIVE
              </span>
            </div>
          </footer>
        )}

        {/* Collapsible Explore Dimension Dock */}
        {exploreMode && storyVisible && (
          <ExploreDock
            activeSector={activeSector}
            intensity={intensity}
            collapsed={dockCollapsed}
            onToggleCollapse={() => setDockCollapsed((c) => !c)}
            onSelectSector={handleSelectSector}
            onChangeIntensity={handleChangeIntensity}
            onExitExplore={handleExitExplore}
          />
        )}
      </div>
    </div>
  );
}

import { chooseVideoFile } from "./aquarium/video";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize, Minimize, Settings2, Volume2, VolumeX } from "lucide-react";
import { AquariumEngine } from "./aquarium/AquariumEngine";
import { loadSettings, saveSettings } from "./aquarium/storage";
import type { AquariumSettings, EngineStats } from "./aquarium/types";
import FloatingClock from "./components/FloatingClock";
import SettingsPanel from "./components/SettingsPanel";

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<AquariumEngine | null>(null);
  const idleTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const regenerateTimer = useRef<number | null>(null);
  const [settings, setSettings] = useState<AquariumSettings>(loadSettings);
  useEffect(() => saveSettings(settings), [settings]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [stats, setStats] = useState<EngineStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const exportRef = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [estimate, setEstimate] = useState("");
  const exportVideo = async (seconds: number, includeAudio: boolean) => {
    const engine = engineRef.current;
    if (!engine || exportRef.current) return;
    const controller = new AbortController();
    exportRef.current = controller;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    try {
      const file = await chooseVideoFile();
      controller.signal.throwIfAborted();
      setProgress(0);
      window.addEventListener("beforeunload", warn);
      const started = performance.now();
      setEstimate("");
      await engine.exportVideo(file, seconds, controller.signal, fraction => {
        setProgress(fraction);
        const elapsed = (performance.now() - started) / 1000;
        if (elapsed >= 5 && fraction > 0 && fraction < 1) {
          const left = Math.ceil(elapsed * (1 - fraction) / fraction);
          setEstimate(left < 60 ? left + " sec left" : "About " + Math.ceil(left / 60) + " min left");
        }
      }, includeAudio);
      showToast("Saved " + file.name);
    } catch (cause) {
      if (controller.signal.aborted) showToast("Export cancelled.");
      else if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        console.error(cause);
        showToast(cause instanceof Error ? cause.message : "Export failed. Check available disk space.");
      }
    } finally {
      window.removeEventListener("beforeunload", warn);
      exportRef.current = null;
      setProgress(null);
    }
  };

  const changeSettings = useCallback((next: AquariumSettings) => {
    setSettings(next);
    engineRef.current?.setSettings(next);
  }, []);

  const regenerateHabitat = useCallback(() => {
    if (regenerateTimer.current !== null) return;
    setRegenerating(true);
    regenerateTimer.current = window.setTimeout(() => {
      try {
        const next = engineRef.current?.regenerateHabitat();
        if (next) setSettings(next);
        showToast("A new habitat has grown around your fish.");
      } catch (cause) {
        console.error(cause);
        showToast("The habitat could not be regenerated. Please try again.");
      } finally {
        regenerateTimer.current = null;
        setRegenerating(false);
      }
    }, 350);
  }, [showToast]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (rootRef.current?.requestFullscreen) await rootRef.current.requestFullscreen();
      else showToast("Fullscreen is not supported by this browser.");
    } catch {
      showToast("The browser declined fullscreen. You can try again from the display controls.");
    }
  }, [showToast]);

  useEffect(() => {
    if (!mountRef.current) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      const engine = new AquariumEngine(mountRef.current, settings, reducedMotion, setStats);
      engineRef.current = engine;
    } catch (cause) {
      console.error(cause);
      setError("This aquarium needs WebGL. Try enabling hardware acceleration or opening it in a current browser.");
    }
    return () => {
      exportRef.current?.abort();
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // The engine is intentionally created once; all later settings flow through setSettings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    const reveal = (event?: Event) => {
      setControlsVisible(true);
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      const touch = event?.type === "touchstart" || (event instanceof PointerEvent && event.pointerType === "touch");
      if (!panelOpen) idleTimer.current = window.setTimeout(() => setControlsVisible(false), touch ? 8000 : 3400);
    };
    reveal();
    window.addEventListener("pointermove", reveal, { passive: true });
    window.addEventListener("pointerdown", reveal, { passive: true });
    window.addEventListener("touchstart", reveal, { passive: true });
    return () => {
      window.removeEventListener("pointermove", reveal);
      window.removeEventListener("pointerdown", reveal);
      window.removeEventListener("touchstart", reveal);
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    };
  }, [panelOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (exportRef.current) return;
      const target = event.target as HTMLElement | null;
      const isEditing = target?.tagName === "INPUT" || target?.tagName === "SELECT" || target?.tagName === "TEXTAREA";
      if (event.key === "Escape") {
        setPanelOpen(false);
        return;
      }
      if (isEditing || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      switch (event.key.toLowerCase()) {
        case "s":
          event.preventDefault();
          setPanelOpen((open) => !open);
          break;
        case "m":
          changeSettings({ ...settings, audioEnabled: !settings.audioEnabled });
          break;
        case "c":
          changeSettings({ ...settings, clockEnabled: !settings.clockEnabled });
          break;
        case "f":
          void toggleFullscreen();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settings, changeSettings, toggleFullscreen]);

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    if (regenerateTimer.current !== null) window.clearTimeout(regenerateTimer.current);
  }, []);

  const uiActive = controlsVisible || panelOpen;

  return (
    <main ref={rootRef} className={`aquarium-app ${uiActive ? "ui-active" : "ui-idle"}`}>
      <div ref={mountRef} className="scene-mount" onPointerMove={event => {
        if (!panelOpen && event.pointerType === "mouse") engineRef.current?.observePointer(event.clientX, event.clientY);
      }} onClick={event => {
        if (!panelOpen) engineRef.current?.feed(event.clientX, event.clientY);
      }} />
      <div className="scene-vignette" />
      <div className="water-glow" />
      <div className={`habitat-transition ${regenerating ? "is-active" : ""}`} />

      {error ? (
        <div className="webgl-error" role="alert">
          <span>STILLWATER</span>
          <h1>The water is still.</h1>
          <p>{error}</p>
        </div>
      ) : (
        <>
          <div hidden={progress !== null}>
            <FloatingClock enabled={settings.clockEnabled} />
            <div className={`brand-overlay ${uiActive ? "is-visible" : ""}`} aria-hidden={!uiActive}>
              <span className="brand-mark"><i /><i /><i /></span>
              <div><strong>STILLWATER</strong><small>PROCEDURAL AQUARIUM</small></div>
            </div>
            <div className={`idle-hint ${uiActive && !panelOpen ? "is-visible" : ""}`}>
              <span>Tap to feed · Controls</span><kbd>S</kbd>
            </div>
            <nav className={`control-dock ${uiActive ? "is-visible" : ""} ${panelOpen ? "is-shifted" : ""}`} aria-label="Aquarium controls">
              <button
                type="button"
                className={settings.audioEnabled ? "is-active" : ""}
                onClick={() => changeSettings({ ...settings, audioEnabled: !settings.audioEnabled })}
                aria-label={settings.audioEnabled ? "Mute bubble sounds" : "Enable bubble sounds"}
                title={settings.audioEnabled ? "Mute sound (M)" : "Enable sound (M)"}
                tabIndex={uiActive ? 0 : -1}
              >
                {settings.audioEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={fullscreen ? "Leave fullscreen" : "Enter fullscreen"}
                title={fullscreen ? "Leave fullscreen (F)" : "Fullscreen (F)"}
                tabIndex={uiActive ? 0 : -1}
              >
                {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>
              <span className="dock-divider" />
              <button
                type="button"
                className={panelOpen ? "is-active" : ""}
                onClick={() => setPanelOpen((open) => !open)}
                aria-label={panelOpen ? "Close aquarium settings" : "Open aquarium settings"}
                aria-expanded={panelOpen}
                title="Aquarium settings (S)"
                tabIndex={uiActive ? 0 : -1}
              >
                <Settings2 size={18} />
              </button>
            </nav>
            <SettingsPanel
              open={panelOpen}
              settings={settings}
              stats={stats}
              fullscreen={fullscreen}
              onChange={changeSettings}
              onClose={() => setPanelOpen(false)}
              onFullscreen={() => void toggleFullscreen()}
              onExport={exportVideo}
              onRegenerate={regenerateHabitat}
              regenerating={regenerating}
            />
          </div>
          {progress !== null && (
            <div className="export-overlay">
              <div role="dialog" aria-label="MP4 export" aria-modal="true">
                <strong>{progress === 1 ? "Saving video…" : "Exporting MP4 · " + Math.floor(progress * 100) + "%"}</strong>
                <progress aria-label="Video rendered" max={1} value={progress} />
                {progress < 1 && estimate && <span>{estimate}</span>}
                <span>Keep this tab open and your device awake.</span>
                <button autoFocus disabled={progress === 1} onClick={() => exportRef.current?.abort()}>Cancel export</button>
              </div>
            </div>
          )}
          <div className={`toast ${toast ? "is-visible" : ""}`} role="status">{toast}</div>
        </>
      )}
    </main>
  );
}

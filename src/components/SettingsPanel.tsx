import { presets, type Preset } from "../aquarium/presets";

function waterLabel(profile: typeof presets[Preset]) {
  return "alien" in profile ? "Alien worlds" : profile.marine ? "Saltwater" : "Freshwater";
}
import { useState } from "react";
import {
  AudioLines,
  Film,
  Aperture,
  Check,
  ChevronRight,
  Clock3,
  Fish,
  Focus,
  Gauge,
  Leaf,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Waves,
  X,
} from "lucide-react";
import { MAX_TOTAL_FISH, availableSpecies, selectHabitat, stockForWater, totalFish } from "../aquarium/species";
import { VEGETATION_GROUPS } from "../aquarium/plants";
import type { AquariumSettings, DofQuality, EngineStats, QualityMode, SpeciesId, VegetationKind } from "../aquarium/types";

type Tab = "fish" | "environment" | "ambience";

interface SettingsPanelProps {
  open: boolean;
  settings: AquariumSettings;
  stats: EngineStats | null;
  fullscreen: boolean;
  onChange: (settings: AquariumSettings) => void;
  onClose: () => void;
  onFullscreen: () => void;
  onRegenerate: () => void;
  onExport: (seconds: number, includeAudio: boolean) => void;
  regenerating: boolean;
}


const speciesColors: Record<SpeciesId, string> = {
  veilglass: "#89dfff", petalwing: "#b29bff", helixplume: "#168ab4", frillspine: "#304992", chitinback: "#9e658e", crownspike: "#2545a1", orbitlure: "#523799", discveil: "#548ad2",
  blueTang: "#2453fa", clownfish: "#ff6915", yellowTang: "#ffdc22", moorish: "#fff6cf", butterfly: "#e49332", gramma: "#9f43db",
  neon: "linear-gradient(135deg, #5be4eb 0 42%, #ec5570 44% 68%, #61777b 70%)",
  guppy: "linear-gradient(135deg, #e8bd4c, #4ea9a0 52%, #df7545)",
  betta: "linear-gradient(135deg, #343d83, #9a326b 55%, #35a0a4)",
  angelfish: "repeating-linear-gradient(120deg, #c7d0c2 0 5px, #405050 6px 8px)",
  goldfish: "linear-gradient(135deg, #ffbf45, #e87421)",
  danio: "repeating-linear-gradient(165deg, #c3cbb5 0 4px, #3b4b72 5px 7px)",
  corydoras: "radial-gradient(circle at 30% 30%, #4c5448 0 8%, transparent 9%), #aaa184",
};

function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`toggle-track ${checked ? "is-on" : ""}`}
    >
      <span className="toggle-thumb">{checked && <Check size={10} strokeWidth={3} />}</span>
    </button>
  );
}

function RangeControl({
  icon,
  label,
  value,
  min,
  max,
  step,
  display,
  disabled = false,
  hint,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  disabled?: boolean;
  hint?: string;
  onChange: (value: number) => void;
}) {
  const progress = ((value - min) / (max - min)) * 100;
  return (
    <label className={`range-control ${disabled ? "is-disabled" : ""}`} title={hint}>
      <span className="control-label">
        <span className="control-name">{icon}{label}</span>
        <span className="control-value">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ "--range-progress": `${progress}%` } as React.CSSProperties}
      />
    </label>
  );
}

function SettingRow({
  icon,
  title,
  detail,
  checked,
  onChange,
  disabled = false,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={`setting-row ${disabled ? "is-disabled" : ""}`}>
      <span className="setting-icon">{icon}</span>
      <span className="setting-copy"><strong>{title}</strong><small>{detail}</small></span>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}

export default function SettingsPanel({
  open,
  settings,
  stats,
  fullscreen,
  onChange,
  onClose,
  onFullscreen,
  onRegenerate,
  onExport,
  regenerating,
}: SettingsPanelProps) {
  const [includeAudio, setIncludeAudio] = useState(true);
  const [seconds, setSeconds] = useState(3600);
  const [tab, setTab] = useState<Tab>("fish");
  const count = totalFish(settings);
  const update = (patch: Partial<AquariumSettings>) => onChange({ ...settings, ...patch });
  const updateStock = (id: SpeciesId, value: number) => {
    onChange({ ...settings, stock: { ...settings.stock, [id]: Math.max(0, Math.min(value, MAX_TOTAL_FISH - count + settings.stock[id])) } });
  };
  const updateVegetation = (kind: VegetationKind, value: number) => {
    onChange({ ...settings, vegetation: { ...settings.vegetation, [kind]: value } });
  };

  return (
    <aside className={`settings-panel ${open ? "is-open" : ""}`} aria-hidden={!open} aria-label="Aquarium settings">
      <div className="panel-header">
        <div>
          <span className="eyebrow">STILLWATER / LIVE</span>
          <h2>Aquarium settings</h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close settings" tabIndex={open ? 0 : -1}>
          <X size={18} />
        </button>
      </div>

      <div className="panel-tabs" role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={tab === "fish"} className={tab === "fish" ? "active" : ""} onClick={() => setTab("fish")} tabIndex={open ? 0 : -1}>
          <Fish size={14} /> Fish
        </button>
        <button type="button" role="tab" aria-selected={tab === "environment"} className={tab === "environment" ? "active" : ""} onClick={() => setTab("environment")} tabIndex={open ? 0 : -1}>
          <Leaf size={14} /> Habitat
        </button>
        <button type="button" role="tab" aria-selected={tab === "ambience"} className={tab === "ambience" ? "active" : ""} onClick={() => setTab("ambience")} tabIndex={open ? 0 : -1}>
          <AudioLines size={14} /> Ambience
        </button>
      </div>

      <div className="panel-scroll">
        {tab === "fish" && (
          <section className="tab-content" role="tabpanel">
            <div className="stock-summary">
              <div><strong>{count}</strong><span>fish in the aquarium</span></div>
              <span className={`stock-status ${count > 34 ? "busy" : ""}`}>{count === 0 ? "Empty" : count > 34 ? "Lively" : "Balanced"}</span>
            </div>
            <p className="section-intro">Fish for {presets[settings.preset].name}. Switch habitats to discover other species.</p>
            <div className="species-list">
              {availableSpecies(settings.preset).map((species) => {
                const value = settings.stock[species.id];
                const atTotalLimit = count >= MAX_TOTAL_FISH;
                return (
                  <article className={`species-row ${value === 0 ? "is-disabled" : ""}`} key={species.id}>
                    <div className="species-topline">
                      <span className="species-swatch" style={{ background: speciesColors[species.id] }} />
                      <div className="species-name">
                        <strong>{species.name}</strong>
                        <em>{species.scientificName ?? species.adultSize}</em>
                      </div>
                      <Toggle checked={value > 0} onChange={() => updateStock(species.id, value > 0 ? 0 : species.defaultCount)} label={`${value > 0 ? "Disable" : "Enable"} ${species.name}`} />
                    </div>
                    <p>{species.description}</p>
                    <div className="species-stepper-row">
                      <span>{value === 0 ? "None stocked" : `${value} ${value === 1 ? "fish" : "fish"} · max ${species.maxCount}`}</span>
                      <div className="stepper">
                        <button type="button" onClick={() => updateStock(species.id, value - 1)} disabled={value === 0} aria-label={`Remove one ${species.name}`} tabIndex={open ? 0 : -1}><Minus size={13} /></button>
                        <output aria-label={`${species.name} count`}>{value}</output>
                        <button type="button" onClick={() => updateStock(species.id, value + 1)} disabled={value >= species.maxCount || atTotalLimit} aria-label={`Add one ${species.name}`} tabIndex={open ? 0 : -1}><Plus size={13} /></button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <button
              type="button"
              className="text-button restore-button"
              onClick={() => update({ stock: stockForWater(settings.preset) })}
              tabIndex={open ? 0 : -1}
            >
              <RotateCcw size={13} /> Restore balanced selection <ChevronRight size={13} />
            </button>
          </section>
        )}

        {tab === "environment" && (
          <section className="tab-content" role="tabpanel">
            <p className="section-intro">Freshwater and saltwater fish counts are saved separately.</p>
            <label className="dof-quality">
              Aquascape
              <select value={settings.preset} disabled={regenerating} onChange={event => {
                const preset = event.target.value as Preset;
                update(selectHabitat(settings, preset));
              }}>
                {["Freshwater", "Saltwater", "Alien worlds"].map(label => (
                  <optgroup key={label} label={label}>
                    {Object.entries(presets).filter(([, profile]) => waterLabel(profile) === label)
                      .map(([id, profile]) => <option key={id} value={id}>{profile.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <button type="button" className="regenerate-button" onClick={onRegenerate} disabled={regenerating}>
              <span className="regenerate-icon"><RotateCcw size={16} /></span>
              <span><strong>{regenerating ? "Creating a new habitat..." : "Regenerate environment"}</strong><small>New scenery. Your fish stay.</small></span>
              <ChevronRight size={15} />
            </button>
            <div className="control-group">
              <RangeControl icon={<Sun size={15} />} label="Lighting" value={settings.lighting} min={0.4} max={1.5} step={0.05} display={`${Math.round(settings.lighting * 100)}%`} onChange={(lighting) => update({ lighting })} />
              <RangeControl icon={<Sparkles size={15} />} label="Floating particles" value={settings.particleDensity} min={0} max={1} step={0.05} display={`${Math.round(settings.particleDensity * 100)}%`} onChange={(particleDensity) => update({ particleDensity })} />
              <RangeControl icon={<Gauge size={15} />} label="Animation speed" value={settings.animationSpeed} min={0.35} max={1.6} step={0.05} display={`${settings.animationSpeed.toFixed(2)}×`} onChange={(animationSpeed) => update({ animationSpeed })} />
            </div>
            <div className="settings-group">
              <SettingRow icon={<Sun size={15} />} title="Follow local time" detail="Dawn at 5 am, dusk at 5 pm, then moonlight" checked={settings.automaticLight} onChange={() => update({ automaticLight: !settings.automaticLight })} />
              <SettingRow icon={<Waves size={16} />} title="Moving caustics" detail="Soft light patterns across the sand" checked={settings.caustics} onChange={() => update({ caustics: !settings.caustics })} />
              <SettingRow icon={<Sparkles size={16} />} title="Rising bubbles" detail="Intermittent streams from three sources" checked={settings.bubbles} onChange={() => update({ bubbles: !settings.bubbles })} />
              <SettingRow icon={<Leaf size={16} />} title="Plant movement" detail="Gentle current through every leaf" checked={settings.plantMotion} onChange={() => update({ plantMotion: !settings.plantMotion })} />
            </div>
            <h3 className="subsection-title">VEGETATION</h3>
            <div className="control-group vegetation-controls">
              {VEGETATION_GROUPS.map((group) => {
                const density = settings.vegetation[group.kind];
                return (
                  <RangeControl
                    key={group.kind}
                    icon={<Leaf size={15} />}
                    label={group.label}
                    hint={group.detail}
                    value={density}
                    min={0}
                    max={1}
                    step={0.05}
                    display={density === 0 ? "Cleared" : `${Math.round(density * 100)}%`}
                    onChange={(value) => updateVegetation(group.kind, value)}
                  />
                );
              })}
              <p>Each aquascape starts with its own planting. Adjust any group to taste.</p>
            </div>
            <h3 className="subsection-title">DEPTH OF FIELD</h3>
            <div className="settings-group">
              <SettingRow icon={<Aperture size={16} />} title="Depth of field" detail="Soft focus beyond the main viewing area" checked={settings.dofEnabled} onChange={() => update({ dofEnabled: !settings.dofEnabled })} />
              <SettingRow icon={<Fish size={16} />} title="Follow foreground fish" detail="Slowly shift focus toward a nearby swimmer" checked={settings.dofFollowFish} disabled={!settings.dofEnabled} onChange={() => update({ dofFollowFish: !settings.dofFollowFish })} />
            </div>
            <div className="control-group dof-controls">
              <RangeControl icon={<Aperture size={15} />} label="Blur intensity" value={settings.dofIntensity} min={0} max={1} step={0.05} display={`${Math.round(settings.dofIntensity * 100)}%`} disabled={!settings.dofEnabled} onChange={(dofIntensity) => update({ dofIntensity })} />
              <RangeControl icon={<Focus size={15} />} label="Focus distance" value={settings.dofFocus} min={-3.5} max={3.5} step={0.1} display={Math.abs(settings.dofFocus) < 0.1 ? "Centre" : `${settings.dofFocus > 0 ? "Front" : "Back"} ${Math.abs(settings.dofFocus).toFixed(1)}`} disabled={!settings.dofEnabled} onChange={(dofFocus) => update({ dofFocus })} />
              <RangeControl icon={<Aperture size={15} />} label="Aperture" value={settings.dofAperture} min={0.1} max={2} step={0.05} display={settings.dofAperture.toFixed(2)} disabled={!settings.dofEnabled} onChange={(dofAperture) => update({ dofAperture })} />
              <RangeControl icon={<Sparkles size={15} />} label="Maximum blur" value={settings.dofMaxBlur} min={1} max={7} step={0.5} display={`${settings.dofMaxBlur.toFixed(1)} px`} disabled={!settings.dofEnabled} onChange={(dofMaxBlur) => update({ dofMaxBlur })} />
              <label className={`dof-quality ${!settings.dofEnabled ? "is-disabled" : ""}`} htmlFor="dof-quality-select">
                <span>Blur quality</span>
                <select id="dof-quality-select" value={settings.dofQuality} disabled={!settings.dofEnabled} onChange={(event) => update({ dofQuality: event.target.value as DofQuality })}>
                  <option value="standard">Standard</option>
                  <option value="low">Low power</option>
                </select>
              </label>
              <p className="dof-note">Focus distance is measured from the centre of the tank. Eco mode uses the low-power blur automatically.</p>
            </div>
            <div className="quality-card">
              <label htmlFor="quality-select"><span><Gauge size={15} /> Rendering quality</span></label>
              <select id="quality-select" value={settings.quality} onChange={(event) => update({ quality: event.target.value as QualityMode })} tabIndex={open ? 0 : -1}>
                <option value="auto">Adaptive (recommended)</option>
                <option value="high">High detail</option>
                <option value="balanced">Balanced</option>
                <option value="eco">Low power</option>
              </select>
              <div className="quality-readout">
                <span className="live-dot" />
                {stats ? `${stats.quality} · ${stats.fps} fps · ${stats.fishCount} active fish` : "Measuring live performance…"}
              </div>
              <p>Adaptive mode waits for sustained load before adjusting resolution and ambient density.</p>
            </div>
          </section>
        )}

        {tab === "ambience" && (
          <section className="tab-content" role="tabpanel">
            <p className="section-intro">Optional, locally synthesized sound and quiet screensaver elements.</p>
            <div className="settings-group">
              <SettingRow icon={<AudioLines size={16} />} title="Underwater bubbles" detail="Randomized position, spacing, and volume" checked={settings.audioEnabled} onChange={() => update({ audioEnabled: !settings.audioEnabled })} />
            </div>
            <div className="control-group audio-volume">
              <RangeControl icon={<AudioLines size={15} />} label="Bubble volume" value={settings.volume} min={0} max={1} step={0.05} display={`${Math.round(settings.volume * 100)}%`} disabled={!settings.audioEnabled && !includeAudio} onChange={(volume) => update({ volume })} />
              <p>Audio is generated on this device and starts only after you enable it. No audio files or services are loaded.</p>
            </div>
            <h3 className="subsection-title">DISPLAY</h3>
            <div className="settings-group">
              <SettingRow icon={<Waves size={16} />} title="Cinematic camera" detail="Slow glides across the aquarium" checked={settings.cinematic} onChange={() => update({ cinematic: !settings.cinematic })} />
              <SettingRow icon={<Sparkles size={16} />} title="Cursor curiosity" detail="A nearby fish may turn toward the pointer" checked={settings.curiosity} onChange={() => update({ curiosity: !settings.curiosity })} />
              <SettingRow icon={<Clock3 size={16} />} title="Floating clock" detail="Appears briefly at unscheduled intervals" checked={settings.clockEnabled} onChange={() => update({ clockEnabled: !settings.clockEnabled })} />
            </div>
            <button type="button" className="fullscreen-row" onClick={onFullscreen} tabIndex={open ? 0 : -1}>
              <span>{fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}</span>
              <span><strong>{fullscreen ? "Leave fullscreen" : "Enter fullscreen"}</strong><small>Use the whole display as a screensaver</small></span>
              <ChevronRight size={15} />
            </button>
            <div className="quality-card video-export">
              <label htmlFor="video-length"><span><Film size={15} /> MP4 video · 1080p · 30 fps</span></label>
              <select id="video-length" value={seconds} onChange={event => setSeconds(Number(event.target.value))}>
                <option value={5}>5 seconds · Test clip</option>
                <option value={60}>1 minute</option>
                <option value={600}>10 minutes</option>
                <option value={1800}>30 minutes</option>
                <option value={3600}>1 hour</option>
              </select>
              <SettingRow icon={<AudioLines size={16} />} title="Include bubble sounds"
                detail={includeAudio && !settings.volume ? "Raise Bubble volume above zero for sound" : "Uses Bubble volume even when live sound is off"}
                checked={includeAudio} onChange={() => setIncludeAudio(!includeAudio)} />
              <p>No controls or clock. About {seconds >= 1000 ? (seconds * (includeAudio ? 1.016 : 1) / 1000).toFixed(1) + " GB" : seconds + " MB"}. Keep the tab open until saved.</p>
              <button className="fullscreen-row" type="button" disabled={regenerating} onClick={() => onExport(seconds, includeAudio)}>
                Export MP4 <ChevronRight size={15} />
              </button>
            </div>
            <div className="shortcut-note">
              <span>Keyboard</span>
              <p><kbd>S</kbd> settings <kbd>M</kbd> sound <kbd>C</kbd> clock <kbd>F</kbd> fullscreen</p>
            </div>
          </section>
        )}
      </div>
      <div className="panel-footer"><span className="live-dot" /> Changes are live · no restart needed</div>
    </aside>
  );
}

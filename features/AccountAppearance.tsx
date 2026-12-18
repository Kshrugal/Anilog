import React, { useContext } from 'react';
import { SurfaceSettings } from './SurfaceSettings';
import { Check } from 'lucide-react';
import { THEMES, ThemeContext } from '../App';

function PreferenceGroup({ label, value, options, onChange }: {
  label: string; value: string; options: [string, string][]; onChange: (value: string) => void;
}) {
  return <div className="account-preference">
    <span>{label}</span>
    <div className="anilog-segments" role="group" aria-label={label}>
      {options.map(([id, name]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  </div>;
}

export function AccountAppearance() {
  const {
    theme, setThemeId, viewMode, setViewMode, density, setDensity,
    backdrop, setBackdrop, showAmbient, setShowAmbient, showTrail, setShowTrail,
    surface, setSurface, solidSurfaces, setSolidSurfaces, reduceEffects, setReduceEffects,
  } = useContext(ThemeContext);
  return <div className="account-settings-grid">
    <section className="account-panel">
      <h3>Theme</h3>
      <div className="account-themes" role="group" aria-label="Theme">
        {Object.values(THEMES).map(option => <button key={option.id} type="button" aria-pressed={theme.id === option.id}
          className="account-theme" onClick={() => setThemeId(option.id)}>
          <span className={`account-theme-swatch bg-gradient-to-br ${option.gradient}`} aria-hidden="true" />
          <span>{option.name}</span>
          {theme.id === option.id && <Check size={15} aria-hidden="true" />}
        </button>)}
      </div>
      <h3>Library display</h3>
      <PreferenceGroup label="Content density" value={density} onChange={setDensity} options={[[ 'comfortable', 'Comfortable' ], [ 'compact', 'Compact' ]]} />
      <PreferenceGroup label="Default library view" value={viewMode} onChange={setViewMode} options={[[ 'grid', 'Grid' ], [ 'list', 'List' ], [ 'journal', 'Journal' ]]} />
    </section>
    <section className="account-panel">
      <h3>Glass and motion</h3>
      <p className="text-sm text-gray-400">Surface, backdrop, star, and motion preferences are saved in this browser. OLED turns off the backdrop, stars and pointer glow.</p>
      <PreferenceGroup label="Surface finish" value={solidSurfaces ? 'solid' : 'glass'} onChange={value => setSolidSurfaces(value === 'solid')} options={[[ 'glass', 'Frosted' ], [ 'solid', 'Solid' ]]} />
      <SurfaceSettings {...{ surface, setSurface, solid: solidSurfaces }} />
      <PreferenceGroup label="Motion" value={reduceEffects ? 'reduce' : 'system'} onChange={value => setReduceEffects(value === 'reduce')} options={[[ 'system', 'Use system' ], [ 'reduce', 'Reduced' ]]} />
      <PreferenceGroup label="Backdrop" value={backdrop} onChange={setBackdrop} options={[[ 'tinted', 'Theme tint' ], [ 'graphite', 'Graphite' ]]} />
      {([['Ambient stars', showAmbient, setShowAmbient], ['Pointer glow', showTrail, setShowTrail]] as const).map(([label, checked, update]) =>
        <label key={label} className="account-preference"><span>{label}</span><input type="checkbox" disabled={surface.black} role="switch" className="anilog-switch" checked={!surface.black && checked} onChange={event => update(event.target.checked)} /></label>)}
    </section>
  </div>;
}

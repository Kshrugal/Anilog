import { useEffect, useState } from 'react';

const defaults = { black: false, opacity: 85, intensity: 100 };
function read() {
  try {
    const value = JSON.parse(localStorage.getItem('anilog_surfaces') || '{}');
    return {
      black: value.black === true,
      opacity: Number.isInteger(value.opacity) ? Math.max(65, Math.min(100, value.opacity)) : defaults.opacity,
      intensity: Number.isInteger(value.intensity) ? Math.max(0, Math.min(100, value.intensity)) : defaults.intensity,
    };
  } catch { return defaults; }
}

export function useSurfaceSettings() {
  const [surface, setSurface] = useState(read);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-oled', surface.black);
    root.style.setProperty('--glass-opacity', surface.opacity + '%');
    root.style.setProperty('--backdrop-intensity', String(surface.intensity / 100));
    try { localStorage.setItem('anilog_surfaces', JSON.stringify(surface)); } catch { /* Session only */ }
    return () => {
      root.removeAttribute('data-oled');
      root.style.removeProperty('--glass-opacity');
      root.style.removeProperty('--backdrop-intensity');
    };
  }, [surface]);
  return { surface, setSurface };
}

export function SurfaceSettings({ surface, setSurface, solid }: ReturnType<typeof useSurfaceSettings> & { solid: boolean }) {
  return <>
    <label className="account-preference"><span>OLED black</span>
      <input type="checkbox" role="switch" className="anilog-switch" checked={surface.black}
        onChange={event => setSurface({ ...surface, black: event.target.checked })} />
    </label>
    {(['opacity', 'intensity'] as const).map(key => {
      const disabled = key === 'opacity' ? solid : surface.black;
      return <label className="surface-slider" key={key} data-disabled={disabled}>
        <span>{key === 'opacity' ? 'Glass opacity' : 'Backdrop intensity'}</span>
        <output>{disabled ? key === 'opacity' ? 'Solid' : 'Off' : surface[key] + '%'}</output>
        <input type="range" min={key === 'opacity' ? 65 : 0} max={100} step={5} disabled={disabled}
          value={surface[key]} onChange={event => setSurface({ ...surface, [key]: Number(event.target.value) })} />
      </label>;
    })}
    <button type="button" className="text-xs text-gray-300 self-start hover:text-white min-h-11" onClick={() => setSurface(defaults)}>Reset surface sliders and OLED</button>
  </>;
}

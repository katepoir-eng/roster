import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

// Shown before sign-in and while the market list loads.
const DUNCAN = {
  name: 'Duncan Farmers Market',
  primary_color: '#dc2626',
  secondary_color: '#7f1d1d',
  logo_url: '/logo-duncan.png',
};

// Always shows which market you are in. People who belong to more than one
// market get a drop-down here to switch.
export default function MarketBanner() {
  const { market: active, markets, switchMarket } = useAuth();
  const market = active || DUNCAN;
  const list = markets || [];
  const canSwitch = list.length > 1;
  const [logoOk, setLogoOk] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', market.primary_color);
    root.style.setProperty('--accent-dim', market.secondary_color);
  }, [market.primary_color, market.secondary_color]);

  // Only show the logo once we know the file is really there.
  useEffect(() => {
    setLogoOk(false);
    let live = true;
    const probe = new window.Image();
    probe.onload = () => { if (live) setLogoOk(true); };
    probe.src = market.logo_url;
    return () => { live = false; };
  }, [market.logo_url]);

  function pick(id) {
    setOpen(false);
    if (id !== market.id) switchMarket(id);
  }

  return (
    <div className="market-banner" style={{ background: market.primary_color, borderBottom: '3px solid ' + market.secondary_color }}>
      <button
        type="button"
        className="market-banner-inner"
        onClick={() => { if (canSwitch) setOpen(o => !o); }}
        style={{ cursor: canSwitch ? 'pointer' : 'default' }}
      >
        {logoOk ? (
          <img className="market-banner-logo" src={market.logo_url} alt={market.name} />
        ) : (
          <span className="market-banner-logo market-banner-fallback">{market.name.charAt(0)}</span>
        )}
        <span className="market-banner-name">{market.name}</span>
        {canSwitch && <span className="market-banner-caret">{open ? '▲' : '▼'}</span>}
      </button>
      {open && canSwitch && (
        <div className="market-switcher">
          {list.map(m => (
            <button
              key={m.id}
              type="button"
              className={'market-switcher-row' + (m.id === market.id ? ' is-active' : '')}
              onClick={() => pick(m.id)}
            >
              <span className="market-switcher-dot" style={{ background: m.primary_color }} />
              <span className="market-switcher-label">{m.name}</span>
              {m.id === market.id && <span className="market-switcher-check">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

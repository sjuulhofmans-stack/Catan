// Tekeningen van dorp, stad, straat en boot; gebruikt door het bord (main.js) en de uitleg van de tegels (js/uitleg-demo.js).
// Stukken van bovenaf, in de stijl van de tegels (ontwerp: artifact "Dorp, stad en straat — 6 varianten",
// gekozen: dorp 6, stad 6, straat 2). Spelerskleur via `color` op de <use> (currentColor in de symbolen).
// Eenheden = bordeenheden (tegelgrootte 1), licht van linksboven.
const PIECE_DEFS = `
<filter id="pc-sh" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.016"/></filter>
<filter id="pc-shU" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.06"/></filter>
<radialGradient id="pc-halo"><stop offset="0" stop-color="#ffe9a0" stop-opacity="0.85"/><stop offset="0.55" stop-color="#ffd36a" stop-opacity="0.35"/><stop offset="1" stop-color="#ffd36a" stop-opacity="0"/></radialGradient>
<radialGradient id="pc-cone"cx="0.36" cy="0.34" r="0.72"><stop offset="0" stop-color="#fff" stop-opacity="0.5"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
<g id="pc-hh">
  <rect x="-0.44" y="-0.24" width="1" height="0.66" fill="#000" opacity="0.5" filter="url(#pc-shU)"/>
  <rect x="-0.5" y="-0.33" width="1" height="0.66" fill="currentColor"/>
  <polygon points="-0.5,-0.33 -0.22,0 -0.5,0.33" fill="#fff" opacity="0.14"/>
  <polygon points="0.5,-0.33 0.22,0 0.5,0.33" fill="#000" opacity="0.2"/>
  <polygon points="-0.5,0.33 -0.22,0 0.22,0 0.5,0.33" fill="#000" opacity="0.32"/>
  <path d="M-0.5 -0.33L-0.22 0L-0.5 0.33M0.5 -0.33L0.22 0L0.5 0.33" fill="none" stroke="#2b1d12" stroke-opacity="0.5" stroke-width="1" vector-effect="non-scaling-stroke"/>
  <line x1="-0.22" y1="0" x2="0.22" y2="0" stroke="#fff" stroke-opacity="0.6" stroke-width="0.05"/>
  <rect x="-0.5" y="-0.33" width="1" height="0.66" fill="none" stroke="#2b1d12" stroke-width="1" vector-effect="non-scaling-stroke"/>
</g>
<g id="pc-t">
  <circle cx="0.08" cy="0.12" r="0.5" fill="#000" opacity="0.5" filter="url(#pc-shU)"/>
  <circle r="0.5" fill="currentColor"/>
  <circle r="0.5" fill="url(#pc-cone)"/>
  <path d="M0 0L0.5 0M0 0L0.25 0.433M0 0L-0.25 0.433M0 0L-0.5 0M0 0L-0.25 -0.433M0 0L0.25 -0.433" stroke="#2b1d12" stroke-opacity="0.35" stroke-width="1" vector-effect="non-scaling-stroke"/>
  <circle r="0.09" fill="#6b4a2b"/>
  <circle r="0.5" fill="none" stroke="#2b1d12" stroke-width="1" vector-effect="non-scaling-stroke"/>
</g>
<g id="pc-dorp">
  <circle cx="0.03" cy="0.045" r="0.21" fill="#000" opacity="0.5" filter="url(#pc-sh)"/>
  <circle r="0.2" fill="currentColor" stroke="#fff8e6" stroke-width="0.022"/>
  <circle r="0.2" fill="url(#pc-cone)" opacity="0.6"/>
  <circle r="0.212" fill="none" stroke="#2b1d12" stroke-width="0.006"/>
  <use href="#pc-hh" color="#a65a3a" transform="rotate(-8) scale(0.24)"/>
</g>
<g id="pc-stad">
  <polygon points="0.33,0.045 0.18,0.305 -0.12,0.305 -0.27,0.045 -0.12,-0.215 0.18,-0.215" fill="#000" opacity="0.5" filter="url(#pc-sh)"/>
  <polygon points="0.3,0 0.15,0.26 -0.15,0.26 -0.3,0 -0.15,-0.26 0.15,-0.26" fill="currentColor" stroke="#fff8e6" stroke-width="0.022" stroke-linejoin="round"/>
  <polygon points="0.3,0 0.15,0.26 -0.15,0.26 -0.3,0 -0.15,-0.26 0.15,-0.26" fill="url(#pc-cone)" opacity="0.6"/>
  <polygon points="0.315,0 0.158,0.273 -0.158,0.273 -0.315,0 -0.158,-0.273 0.158,-0.273" fill="none" stroke="#2b1d12" stroke-width="0.006"/>
  <use href="#pc-hh" color="#a65a3a" transform="translate(-0.07 -0.07) rotate(10) scale(0.17)"/>
  <use href="#pc-hh" color="#a65a3a" transform="translate(0.1 0.03) rotate(-15) scale(0.15)"/>
  <use href="#pc-hh" color="#a65a3a" transform="translate(-0.06 0.12) rotate(5) scale(0.15)"/>
  <use href="#pc-t" color="#8d8478" transform="translate(0.1 -0.13) scale(0.1)"/>
</g>
<g id="pc-straat">
  <rect x="-0.26" y="-0.015" width="0.56" height="0.09" rx="0.03" fill="#000" opacity="0.45" filter="url(#pc-sh)"/>
  <rect x="-0.28" y="-0.04" width="0.56" height="0.08" rx="0.015" fill="currentColor"/>
  <rect x="-0.28" y="-0.04" width="0.56" height="0.04" rx="0.015" fill="#fff" opacity="0.13"/>
  <line x1="-0.28" y1="0" x2="0.28" y2="0" stroke="#000" stroke-opacity="0.35" stroke-width="0.005"/>
  <line x1="-0.28" y1="-0.02" x2="0.28" y2="-0.02" stroke="#000" stroke-opacity="0.35" stroke-width="0.04" stroke-dasharray="0.005 0.035"/>
  <line x1="-0.28" y1="0.02" x2="0.28" y2="0.02" stroke="#000" stroke-opacity="0.35" stroke-width="0.04" stroke-dasharray="0.005 0.035" stroke-dashoffset="0.02"/>
  <rect x="-0.28" y="-0.04" width="0.56" height="0.08" rx="0.015" fill="none" stroke="#2b1d12" stroke-width="0.006"/>
</g>
<g id="pc-boot">
  <path d="M0.34 0.03 C0.24 -0.06 -0.1 -0.07 -0.27 -0.045 L-0.29 0.1 C-0.1 0.125 0.24 0.115 0.34 0.03 Z" fill="#000" opacity="0.45" filter="url(#pc-sh)"/>
  <path d="M0.32 0 C0.22 -0.09 -0.12 -0.1 -0.28 -0.075 L-0.3 0.075 C-0.12 0.1 0.22 0.09 0.32 0 Z" fill="currentColor" stroke="#fff8e6" stroke-width="0.016"/>
  <path d="M0.32 0 C0.22 -0.09 -0.12 -0.1 -0.28 -0.075 L-0.3 0.075 C-0.12 0.1 0.22 0.09 0.32 0 Z" fill="url(#pc-cone)" opacity="0.55"/>
  <path d="M0.23 0 C0.15 -0.055 -0.1 -0.06 -0.22 -0.045 L-0.235 0.045 C-0.1 0.06 0.15 0.055 0.23 0 Z" fill="#9a6a3c"/>
  <path d="M-0.2 -0.03 H0.18 M-0.2 0.015 H0.2" stroke="#6b4a2b" stroke-width="0.006" opacity="0.7"/>
  <path d="M0.02 -0.17 Q0.12 0 0.02 0.17 L-0.025 0.17 Q0.06 0 -0.025 -0.17 Z" fill="#fff6e0" stroke="#2b1d12" stroke-width="0.006"/>
  <circle cx="0" cy="0" r="0.02" fill="#4a3220"/>
  <path d="M0.32 0 C0.22 -0.09 -0.12 -0.1 -0.28 -0.075 L-0.3 0.075 C-0.12 0.1 0.22 0.09 0.32 0 Z" fill="none" stroke="#2b1d12" stroke-width="0.006"/>
</g>`;

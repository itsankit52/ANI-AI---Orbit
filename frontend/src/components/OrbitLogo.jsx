/**
 * OrbitLogo — two variants:
 *   - Default (small): a minimal inline SVG icon for headers/sidebars (1em).
 *   - 3D (large): a full animated 3D-perspective orbit logo for the welcome screen.
 *
 * Usage:
 *   <OrbitLogo />               → small icon, inherits currentColor
 *   <OrbitLogo variant="3d" />  → large animated 3D logo
 */
export function OrbitLogo({ className = '', title, variant = 'icon' }) {
  if (variant === '3d') {
    return <OrbitLogo3D />;
  }

  return (
    <svg
      className={`orbit-logo ${className}`.trim()}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : 'true'}
      aria-label={title}
      focusable="false"
    >
      {/* Orbit ring */}
      <ellipse
        cx="12"
        cy="12"
        rx="10"
        ry="4"
        transform="rotate(-30 12 12)"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.8"
      />
      {/* Core sphere */}
      <circle cx="12" cy="12" r="3.8" fill="currentColor" />
      {/* Satellite */}
      <circle cx="20.4" cy="7.2" r="1.7" fill="currentColor" opacity="0.75" />
    </svg>
  );
}

/**
 * Full 3D animated orbit logo for the welcome screen.
 * Uses SVG with CSS 3D-perspective transforms and gradients to simulate
 * a metallic sphere with two orbital rings at different tilt angles.
 */
function OrbitLogo3D() {
  const id = 'orbit3d';
  return (
    <svg
      viewBox="0 0 100 100"
      width="140"
      height="140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Orbit.ai"
      role="img"
      style={{ overflow: 'visible', display: 'block' }}
    >
      <defs>
        {/* Sphere gradient — simulates 3D metallic/glass shading */}
        <radialGradient id={`${id}-sphere`} cx="38%" cy="32%" r="58%" fx="38%" fy="32%">
          <stop offset="0%"   stopColor="var(--orbit-sphere-top)" stopOpacity="1" />
          <stop offset="45%"  stopColor="var(--orbit-sphere-mid)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--orbit-sphere-low)" stopOpacity="1" />
        </radialGradient>

        {/* Specular highlight on sphere */}
        <radialGradient id={`${id}-specular`} cx="30%" cy="25%" r="30%">
          <stop offset="0%"   stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>

        {/* Ambient shadow below sphere */}
        <radialGradient id={`${id}-shadow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%"   stopColor="var(--orbit-shadow)" stopOpacity="0.6" />
          <stop offset="100%" stopColor="var(--orbit-shadow)" stopOpacity="0" />
        </radialGradient>

        {/* Satellite gradient */}
        <radialGradient id={`${id}-sat1`} cx="35%" cy="30%" r="60%">
          <stop offset="0%"   stopColor="var(--orbit-satellite)" />
          <stop offset="100%" stopColor="var(--orbit-sphere-low)" />
        </radialGradient>

        {/* Glow filter for rings */}
        <filter id={`${id}-glow`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Soft glow for the whole logo */}
        <filter id={`${id}-bloom`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      {/* ── Ambient ground shadow ── */}
      <ellipse
        cx="50" cy="88"
        rx="22" ry="5"
        fill={`url(#${id}-shadow)`}
        opacity="0.5"
      />

      {/* ── Outer orbit ring (tilted ~72° with perspective) ──
           Uses a CSS animation via className for rotation */}
      <g className="orbit-ring-outer" filter={`url(#${id}-glow)`}>
        {/* Back half of outer ring (behind sphere, dimmer) */}
        <ellipse
          cx="50" cy="50"
          rx="38" ry="11"
          stroke="var(--orbit-ring-stroke)"
          strokeWidth="1.5"
          strokeDasharray="80 40"
          strokeDashoffset="0"
          opacity="0.5"
          fill="none"
        />
        {/* Front half of outer ring (in front of sphere, brighter) */}
        <ellipse
          cx="50" cy="50"
          rx="38" ry="11"
          stroke="var(--orbit-ring-stroke)"
          strokeWidth="1.8"
          strokeDasharray="40 80"
          strokeDashoffset="40"
          opacity="0.9"
          fill="none"
        />
      </g>

      {/* ── Inner orbit ring (different tilt angle) ── */}
      <g className="orbit-ring-inner" filter={`url(#${id}-glow)`}>
        <ellipse
          cx="50" cy="50"
          rx="30" ry="8"
          stroke="var(--orbit-ring-stroke2)"
          strokeWidth="1.3"
          strokeDasharray="65 35"
          strokeDashoffset="0"
          opacity="0.5"
          fill="none"
        />
        <ellipse
          cx="50" cy="50"
          rx="30" ry="8"
          stroke="var(--orbit-ring-stroke2)"
          strokeWidth="1.5"
          strokeDasharray="35 65"
          strokeDashoffset="35"
          opacity="0.85"
          fill="none"
        />
      </g>

      {/* ── Core sphere ── */}
      <g className="orbit-sphere-core">
        {/* Base sphere */}
        <circle
          cx="50" cy="50"
          r="17"
          fill={`url(#${id}-sphere)`}
        />
        {/* Specular highlight (glass-like) */}
        <circle
          cx="50" cy="50"
          r="17"
          fill={`url(#${id}-specular)`}
        />
        {/* Fine rim highlight */}
        <circle
          cx="50" cy="50"
          r="17"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.8"
          fill="none"
        />
      </g>

      {/* ── Orbital satellite 1 (follows outer ring) ── */}
      <g className="orbit-satellite-dot">
        <circle
          cx="50" cy="50"
          r="3.2"
          fill={`url(#${id}-sat1)`}
        />
        <circle
          cx="50" cy="50"
          r="3.2"
          stroke="rgba(255,255,255,0.25)"
          strokeWidth="0.6"
          fill="none"
        />
      </g>

      {/* ── Orbital satellite 2 (follows inner ring, smaller) ── */}
      <g className="orbit-satellite-dot2">
        <circle
          cx="50" cy="50"
          r="2"
          fill="var(--orbit-satellite)"
          opacity="0.7"
        />
      </g>
    </svg>
  );
}

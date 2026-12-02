/**
 * Orbit AI brand mark: a core with a tilted orbit ring and satellite.
 * Uses currentColor and 1em sizing so it drops into existing icon slots
 * (header, sidebar, empty state) and follows the active theme.
 */
export function OrbitLogo({ className = '', title }) {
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
      <ellipse
        cx="12"
        cy="12"
        rx="10"
        ry="4.2"
        transform="rotate(-30 12 12)"
        stroke="currentColor"
        strokeWidth="1.6"
        opacity="0.85"
      />
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <circle cx="20.66" cy="7" r="1.9" fill="currentColor" />
    </svg>
  );
}

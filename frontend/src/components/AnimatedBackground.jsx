/**
 * AnimatedBackground — a minimal, clean background layer.
 * Renders a fixed <div> that the CSS rules in ani.css style with:
 *   - A subtle dot-grid texture (::before pseudo)
 *   - A single soft radial glow behind the content (::after pseudo)
 * No JS-driven particles, no noise, no grid lines.
 */
export function AnimatedBackground() {
  return <div className="background" aria-hidden="true" />;
}

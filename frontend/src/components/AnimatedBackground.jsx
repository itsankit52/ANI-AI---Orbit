import { useMemo } from 'react';

export function AnimatedBackground() {
  const particles = useMemo(() => {
    return Array.from({ length: 50 }, (_, index) => {
      const size = Math.random() * 4 + 1;
      const hue = 200 + Math.random() * 100;
      const duration = 20 + Math.random() * 30;
      const delay = Math.random() * -50;
      const moveX = `${Math.random() * 100 - 50}px`;
      const moveY = `${Math.random() * 100 - 50}px`;

      return {
        id: index,
        style: {
          width: `${size}px`,
          height: `${size}px`,
          left: `${Math.random() * 100}%`,
          top: `${Math.random() * 100}%`,
          backgroundColor: `hsl(${hue}, 100%, 70%)`,
          boxShadow: `0 0 ${size * 2}px hsl(${hue}, 100%, 70%)`,
          animation: `particleFloat ${duration}s linear ${delay}s infinite`,
          '--move-x': moveX,
          '--move-y': moveY,
        },
      };
    });
  }, []);

  return (
    <div className="background" aria-hidden="true">
      <div className="nebula" />
      <div className="grid-lines" />
      <div className="particles" id="particles">
        {particles.map((p) => (
          <div key={p.id} className="particle" style={p.style} />
        ))}
      </div>
    </div>
  );
}

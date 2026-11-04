import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

// Все иллюстрации нарисованы в SVG прямо в коде: они работают без внешних сервисов и лицензий,
// а цвета берут из темы сайта, поэтому подходят и для светлой, и для тёмной темы.

const ICONS: Record<string, ReactNode> = {
  R: <path d="M14.7 6.3a4 4 0 0 0-5.4 5l-6 6a1.9 1.9 0 0 0 2.7 2.7l6-6a4 4 0 0 0 5-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />,
  I: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9" />,
  A: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.9 2-2 0-.6-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="11" cy="7.5" r="1" />
      <circle cx="16" cy="9" r="1" />
    </>
  ),
  S: (
    <>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M21 20v-1a4 4 0 0 0-3-3.8M15.5 4.6a3.5 3.5 0 0 1 0 6.8" />
    </>
  ),
  E: <path d="M5 21V4M5 4c3-2 6 2 9 0s4-1 5 0v9c-1-1-2-2-5 0s-6-2-9 0" />,
  C: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 10h16M4 15h16M10 10v10" />
    </>
  ),
};

export const LETTERS = ["R", "I", "A", "S", "E", "C"];

export function TypeIcon({ letter, size = 24 }: { letter: string; size?: number }) {
  return (
    <svg className="type-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {ICONS[letter]}
    </svg>
  );
}

/** Шестиугольник Холланда на главной: шесть типов и компас в центре. */
export function HeroScene() {
  const { t } = useI18n();
  const vertex = (index: number, radius: number) => {
    const angle = (Math.PI / 3) * index - Math.PI / 2;
    return [210 + radius * Math.cos(angle), 210 + radius * Math.sin(angle)];
  };
  const outline = (radius: number) => LETTERS.map((_, i) => vertex(i, radius).join(",")).join(" ");

  return (
    <svg className="hero-scene" viewBox="0 0 420 420" aria-hidden="true">
      <polygon className="hero-plate" points={outline(205)} />
      <polygon className="hero-orbit" points={outline(128)} />
      <g className="hero-compass">
        <circle cx="210" cy="210" r="44" className="compass-face" />
        <g className="compass-needle">
          <path d="M210 176l9 34h-18z" className="needle-north" />
          <path d="M210 244l-9-34h18z" className="needle-south" />
        </g>
        <circle cx="210" cy="210" r="4" className="compass-pin" />
      </g>
      {LETTERS.map((letter, index) => {
        const [x, y] = vertex(index, 128);
        return (
          <g
            key={letter}
            className="hero-node"
            style={{ "--delay": `${index * -0.7}s`, "--enter": `${index * 0.09}s` } as CSSProperties}
          >
            <circle cx={x} cy={y} r="27" className="node-disc" />
            <g transform={`translate(${x - 12} ${y - 12})`}>
              <TypeIcon letter={letter} />
            </g>
            <text x={x} y={y + 43} textAnchor="middle" className="hero-name">
              {t(`dim.${letter}` as StringKey)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Дорога к горам с указателем: для страниц входа и пустых состояний. */
export function PathScene() {
  return (
    <svg className="path-scene" viewBox="0 0 480 360" aria-hidden="true">
      <rect width="480" height="360" className="scene-sky" />
      <circle cx="350" cy="120" r="40" className="scene-sun" />
      <g className="scene-cloud">
        <path d="M60 92a16 16 0 0 1 30-6 13 13 0 0 1 21 11 11 11 0 0 1-3 21H64a13 13 0 0 1-4-26z" />
      </g>
      <g className="scene-cloud slow">
        <path d="M270 58a11 11 0 0 1 21-4 9 9 0 0 1 14 7 8 8 0 0 1-2 15h-30a9 9 0 0 1-3-18z" />
      </g>
      <path d="M0 240L90 130l70 80 60-60 110 110 60-50 90 80v70H0z" className="scene-far" />
      <path d="M0 290l110-70 110 50 120-60 140 80v70H0z" className="scene-near" />
      <path
        d="M170 360c30-40 110-40 120-80s-70-30-50-60c8-12 26-22 50-30"
        className="scene-road"
        pathLength={100}
      />
      <g className="scene-sign">
        <path d="M112 330v-76" />
        <path d="M112 262h48l12 10-12 10h-48z" className="sign-board" />
      </g>
    </svg>
  );
}

/** Показывает содержимое плавно, когда оно появляется на экране. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? "visible" : ""} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

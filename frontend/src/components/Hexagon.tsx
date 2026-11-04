import { useState } from "react";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

// Порядок RIASEC задаёт расположение типов на шестиугольнике Холланда:
// соседние типы ближе друг к другу по смыслу, поэтому порядок менять нельзя.
const LETTERS = ["R", "I", "A", "S", "E", "C"];
const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 118;
const RINGS = [25, 50, 75, 100];

function point(index: number, value: number): [number, number] {
  const angle = (Math.PI / 3) * index - Math.PI / 2;
  const distance = (RADIUS * value) / 100;
  return [CENTER + distance * Math.cos(angle), CENTER + distance * Math.sin(angle)];
}

const path = (values: number[]) =>
  values
    .map((value, index) => point(index, value).map((n) => n.toFixed(1)).join(","))
    .join(" ");

export function Hexagon({ scores }: { scores: Record<string, number> }) {
  const { t } = useI18n();
  const [active, setActive] = useState<string | null>(null);
  const values = LETTERS.map((letter) => scores[letter] ?? 0);

  return (
    <div className="hexagon">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={t("results.profile")}>
        {RINGS.map((ring) => (
          <polygon key={ring} className="hex-ring" points={path(LETTERS.map(() => ring))} />
        ))}
        {LETTERS.map((letter, index) => {
          const [x, y] = point(index, 100);
          return <line key={letter} className="hex-axis" x1={CENTER} y1={CENTER} x2={x} y2={y} />;
        })}
        <polygon className="hex-area" points={path(values)} />
        {LETTERS.map((letter, index) => {
          const [labelX, labelY] = point(index, 118);
          const [x, y] = point(index, values[index]);
          return (
            <g
              key={letter}
              onMouseEnter={() => setActive(letter)}
              onMouseLeave={() => setActive(null)}
            >
              <text className="hex-label" x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central">
                {letter}
              </text>
              <circle className={active === letter ? "hex-dot active" : "hex-dot"} cx={x} cy={y} r={active === letter ? 7 : 5} />
              <circle cx={x} cy={y} r={18} fill="transparent">
                <title>{`${t(`dim.${letter}` as StringKey)}: ${values[index]}`}</title>
              </circle>
            </g>
          );
        })}
      </svg>

      <table className="score-table">
        <caption className="sr-only">{t("results.scaleHint")}</caption>
        <tbody>
          {LETTERS.map((letter, index) => (
            <tr
              key={letter}
              className={active === letter ? "active" : undefined}
              onMouseEnter={() => setActive(letter)}
              onMouseLeave={() => setActive(null)}
            >
              <th scope="row">
                <b>{letter}</b> {t(`dim.${letter}` as StringKey)}
                <small>{t(`dimHint.${letter}` as StringKey)}</small>
              </th>
              <td className="score-bar" aria-hidden="true">
                <span style={{ width: `${values[index]}%` }} />
              </td>
              <td className="score-value">{values[index]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

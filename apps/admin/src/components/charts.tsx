import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { formatCompact, formatCount } from "../lib/format";

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

const HEIGHT = 200;
const PAD = { top: 12, right: 12, bottom: 24, left: 40 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((candidate) => candidate * magnitude >= value) ?? 10;
  return step * magnitude;
}

const shortDate = (date: string) => date.slice(5).replace("-", "/");

/** 위쪽만 둥근 막대(데이터 끝 4px, 바닥은 기준선에 붙인다). */
function columnPath(x: number, y: number, width: number, height: number, rounded: boolean) {
  const r = rounded ? Math.min(4, width / 2, height) : 0;
  return `M${x} ${y + height}V${y + r}q0 ${-r} ${r} ${-r}H${x + width - r}q${r} 0 ${r} ${r}V${y + height}Z`;
}

/**
 * 날짜별 추이. line은 비교용, stacked는 합이 뜻을 갖는 값에 쓴다. 세로축은 하나만 둔다.
 * 마우스를 올리거나 방향키로 날짜를 옮기면 그날 값을 모두 보여준다.
 */
export function TrendChart({
  title,
  type,
  dates,
  series
}: {
  title: string;
  type: "line" | "stacked";
  dates: string[];
  series: ChartSeries[];
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const count = dates.length;
  const plotWidth = Math.max(1, width - PAD.left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const band = plotWidth / Math.max(1, count);
  const totals = dates.map((_, i) =>
    type === "stacked"
      ? series.reduce((sum, item) => sum + item.values[i], 0)
      : Math.max(0, ...series.map((item) => item.values[i]))
  );
  const max = niceMax(Math.max(0, ...totals));
  const x = (i: number) => PAD.left + band * (i + 0.5);
  const y = (value: number) => PAD.top + plotHeight * (1 - value / max);
  const barWidth = Math.min(24, Math.max(2, band * 0.68));
  const labelled = [...new Set([0, Math.floor((count - 1) / 2), count - 1])].filter((i) => i >= 0);
  const current = active !== null && active < count ? active : null;

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - box.left - PAD.left) / band);
    setActive(Math.max(0, Math.min(count - 1, index)));
  };

  const step = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    setActive(Math.max(0, Math.min(count - 1, (active ?? (delta < 0 ? count : -1)) + delta)));
  };

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {series.length > 1 ? (
        <ul className="legend">
          {series.map((item) => (
            <li key={item.key}>
              <span className={type === "line" ? "swatch swatch-line" : "swatch"} style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div
        className="chart-plot"
        ref={ref}
        tabIndex={0}
        role="img"
        aria-label={`${title} 추이 그래프. 왼쪽·오른쪽 방향키로 날짜별 값을 볼 수 있어요.`}
        onKeyDown={step}
        onBlur={() => setActive(null)}
      >
        <svg
          width={width}
          height={HEIGHT}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          aria-hidden
        >
          {[0, max / 2, max].map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? "axis-base" : "grid-line"}
              />
              <text x={PAD.left - 6} y={y(tick) + 4} textAnchor="end" className="tick">
                {formatCompact(tick)}
              </text>
            </g>
          ))}
          {labelled.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={HEIGHT - 8}
              textAnchor={count > 1 && i === 0 ? "start" : count > 1 && i === count - 1 ? "end" : "middle"}
              className="tick"
            >
              {shortDate(dates[i])}
            </text>
          ))}
          {current !== null ? (
            <line x1={x(current)} x2={x(current)} y1={PAD.top} y2={PAD.top + plotHeight} className="crosshair" />
          ) : null}
          {type === "stacked"
            ? dates.map((date, i) => {
                const visible = series.filter((item) => item.values[i] > 0);
                let base = 0;
                return (
                  <g key={date}>
                    {visible.map((item, order) => {
                      const top = y(base + item.values[i]);
                      // 조각 사이에 2px 바탕색 틈을 둔다.
                      const height = Math.max(1, y(base) - top - (order > 0 ? 2 : 0));
                      base += item.values[i];
                      return (
                        <path
                          key={item.key}
                          d={columnPath(x(i) - barWidth / 2, top, barWidth, height, order === visible.length - 1)}
                          fill={item.color}
                        />
                      );
                    })}
                  </g>
                );
              })
            : series.map((item) => (
                <g key={item.key}>
                  <polyline
                    points={item.values.map((value, i) => `${x(i)},${y(value)}`).join(" ")}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                  {[current ?? count - 1].map((i) =>
                    i >= 0 ? (
                      <circle key={i} cx={x(i)} cy={y(item.values[i])} r={4} fill={item.color} className="marker" />
                    ) : null
                  )}
                </g>
              ))}
        </svg>
        {current !== null ? (
          <div
            className="tooltip"
            role="status"
            style={x(current) > width / 2 ? { right: width - x(current) + 8 } : { left: x(current) + 8 }}
          >
            <strong>{dates[current]}</strong>
            {series.map((item) => (
              <span key={item.key}>
                <i className="swatch" style={{ background: item.color }} />
                {item.label} {formatCount(item.values[current])}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </figure>
  );
}

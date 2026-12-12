import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatTime } from "../../lib/time";
import { linePath, nearestIndex, slideAt, toXY } from "../../lib/insights";

// A8 — "Where students stop": share of the students who started a lecture that heard each
// part, over lecture time, with a dashed marker where each slide starts. Plain SVG (no chart
// library); hover or arrow keys move a crosshair with the value; a table view is below.
const W = 600;
const H = 180;
const PAD = { left: 36, right: 12, top: 18, bottom: 24 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const LINE = "#4f46e5"; // indigo-600, checked against the white surface

export default function ListeningCurve({ curve, duration, slides = [], started }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(null);
  if (!curve?.length) return <p className="text-sm text-gray-500">{t("insightsNoListening")}</p>;

  const span = Math.max(duration || 0, curve.at(-1).t, 1);
  const box = { width: PLOT_W, height: PLOT_H, left: PAD.left, top: PAD.top };
  const xy = toXY(curve, span, box);
  // The last point stands for the lecture's last slice: draw the line on to the end
  const drawn = curve.at(-1).t < span ? [...xy, toXY([{ t: span, p: curve.at(-1).p }], span, box)[0]] : xy;
  const xFor = (sec) => PAD.left + (sec / span) * PLOT_W;
  const minuteStep = span > 1800 ? 600 : span > 600 ? 300 : span > 120 ? 60 : 30;
  const xTicks = [];
  for (let s = 0; s <= span; s += minuteStep) xTicks.push(s);

  const onPointer = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(nearestIndex(xy, ((e.clientX - box.left) / box.width) * W));
  };
  const onKey = (e) => {
    if (e.key === "ArrowRight") setActive((i) => Math.min(curve.length - 1, (i ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? 1) - 1));
    else return;
    e.preventDefault();
  };

  const point = active != null ? curve[active] : null;
  const slide = point ? slideAt(slides, point.t) : null;

  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium text-gray-800">
        {t("insightsCurveTitle")} <span className="font-normal text-gray-500">({t("insightsOfStarted", { count: started })})</span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
          role="img"
          aria-label={t("insightsCurveTitle")}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          data-testid="listening-curve"
        >
          {/* Recessive grid and axes */}
          {[0, 50, 100].map((p) => {
            const y = PAD.top + (1 - p / 100) * PLOT_H;
            return (
              <g key={p}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="#e5e7eb" strokeWidth="1" />
                <text x={PAD.left - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#6b7280">
                  {p}%
                </text>
              </g>
            );
          })}
          {xTicks.map((s) => (
            <text key={s} x={xFor(s)} y={H - 6} textAnchor="middle" fontSize="11" fill="#6b7280">
              {formatTime(s)}
            </text>
          ))}
          {/* Slide starts */}
          {slides.map((s) => (
            <g key={s.slideNumber}>
              <line x1={xFor(s.startTime)} x2={xFor(s.startTime)} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="#9ca3af" strokeWidth="1" strokeDasharray="3 3" />
              <text x={xFor(s.startTime) + 3} y={PAD.top - 5} fontSize="10" fill="#6b7280">
                {s.slideNumber}
              </text>
            </g>
          ))}
          <path d={linePath(drawn)} fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {point && (
            <>
              <line x1={xy[active].x} x2={xy[active].x} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="#374151" strokeWidth="1" />
              <circle cx={xy[active].x} cy={xy[active].y} r="4.5" fill={LINE} stroke="#fff" strokeWidth="2" />
            </>
          )}
        </svg>
        {point && (
          <div
            className="absolute top-1 pointer-events-none bg-white border rounded-md shadow px-2 py-1 text-xs text-gray-800 whitespace-nowrap"
            style={{ left: `${Math.min(80, Math.max(0, (xy[active].x / W) * 100 - 10))}%` }}
            data-testid="curve-tooltip"
          >
            {formatTime(point.t)}
            {slide && ` · ${t("slideN", { n: slide.slideNumber })}`} · <strong>{point.p}%</strong> {t("insightsHeardIt")}
          </div>
        )}
      </div>
      {slides.length > 0 && <p className="text-xs text-gray-500">{t("insightsSlideMarkers")}</p>}
      <details className="text-xs text-gray-600">
        <summary className="cursor-pointer">{t("showAsTable")}</summary>
        <table className="mt-2 w-full max-w-xs">
          <thead>
            <tr className="text-left text-gray-500">
              <th className="font-medium py-0.5">{t("insightsTime")}</th>
              <th className="font-medium py-0.5 text-right">{t("insightsHeardShare")}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {curve.map((p) => (
              <tr key={p.t}>
                <td>{formatTime(p.t)}</td>
                <td className="text-right">{p.p}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

import { useState } from 'react';
import useElementWidth from '../../hooks/useElementWidth';
import AnimatedNumber from '../../components/AnimatedNumber';
import {
  IconCalendarWeek,
  IconCheckCircle,
  IconClock,
  IconDownload,
  IconRefresh,
  IconTimer,
  IconTrendingUp,
  IconUsers,
} from '../../components/icons';
import { formatDurationShort } from '../../utils/formatters';
import { STATUS_ORDER, STATUS_INFO, niceCeil, formatShortDate, formatLongDate } from './adminStatsHelpers';

const ICONS = {
  check: IconCheckCircle,
  timer: IconTimer,
  clock: IconClock,
  users: IconUsers,
  trend: IconTrendingUp,
  calendar: IconCalendarWeek,
  download: IconDownload,
  refresh: IconRefresh,
};

export function Icon({ type }) {
  const Glyph = ICONS[type];
  return Glyph ? <Glyph /> : null;
}

export function CompletionRing({ value }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (v / 100) * c;
  return (
    <div className="astat-ring" aria-label={`Taux de complétion : ${v}%`}>
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle className="astat-ring-track" cx="42" cy="42" r={r} />
        <circle
          className="astat-ring-value"
          cx="42"
          cy="42"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={dashOffset}
          style={{ '--ring-start': c, '--ring-offset': dashOffset }}
        />
      </svg>
      <AnimatedNumber value={v} format={(current) => `${Math.round(current)}%`} />
    </div>
  );
}

export function ActivityChart({ rows, metric }) {
  const [hover, setHover] = useState(null);
  const [wrapRef, wrapWidth] = useElementWidth(860);
  const displayed = rows.length > 30 ? rows.slice(-30) : rows;

  if (displayed.length === 0) {
    return (
      <div className="astat-empty-chart">
        <span className="astat-empty-icon"><Icon type="trend" /></span>
        <h3>Aucune activité sur cette période</h3>
        <p>Le temps travaillé et les tâches terminées de l'équipe apparaîtront ici.</p>
      </div>
    );
  }

  const isConnected = metric === 'connected_seconds';
  const isDuration = metric === 'hours_worked_seconds' || isConnected;
  const getVal = (row) =>
    isDuration ? Number(row[metric] || 0) / 3600 : Number(row.tasks_confirmed || 0);

  const W = Math.max(280, wrapWidth);
  const H = W < 560 ? 220 : 300;
  const pad = { t: 22, r: 16, b: 42, l: 46 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const rawMax = Math.max(...displayed.map(getVal), isDuration ? 0.5 : 1);
  const maxV = niceCeil(rawMax);
  const stepX = displayed.length > 1 ? iw / (displayed.length - 1) : 0;
  const xAt = (i) => (displayed.length > 1 ? pad.l + stepX * i : pad.l + iw / 2);

  const pts = displayed.map((row, i) => {
    const v = getVal(row);
    return { x: xAt(i), y: pad.t + ih - (v / maxV) * ih, v, row };
  });
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${pad.t + ih} L ${pts[0].x.toFixed(1)} ${pad.t + ih} Z`;
  // Une date tous les ~80 px au plus, pour qu'elles ne se chevauchent pas.
  const labelEvery = Math.ceil(displayed.length / Math.max(2, Math.min(8, Math.floor(iw / 80))));
  const gridSteps = [0, 0.25, 0.5, 0.75, 1];

  const fmtVal = (v) => (isDuration ? `${v.toFixed(v < 10 ? 1 : 0)}h` : String(Math.round(v)));

  function onMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let idx = displayed.length > 1 ? Math.round((px - pad.l) / stepX) : 0;
    idx = Math.max(0, Math.min(displayed.length - 1, idx));
    setHover(idx);
  }

  const hp = hover != null ? pts[hover] : null;

  return (
    <div className="astat-chart-wrap" ref={wrapRef} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg className="astat-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img"
        aria-label={`Évolution : ${isConnected ? 'temps de connexion' : isDuration ? 'heures travaillées' : 'tâches terminées'}`}>
        <defs>
          <linearGradient id="astat-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent-lighter)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--color-accent-lighter)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridSteps.map((ratio) => {
          const y = pad.t + ih - ratio * ih;
          return (
            <g key={ratio}>
              <line className="astat-grid" x1={pad.l} y1={y} x2={W - pad.r} y2={y} />
              <text className="astat-axis-label" x={pad.l - 10} y={y + 4} textAnchor="end">
                {fmtVal(maxV * ratio)}
              </text>
            </g>
          );
        })}

        <path className="astat-area" d={areaPath} fill="url(#astat-area-grad)" />
        <path className="astat-line" d={linePath} pathLength="1" />

        {pts.map((p, i) =>
          (i % labelEvery === 0 && displayed.length - 1 - i >= labelEvery) || i === displayed.length - 1 ? (
            <text key={`lbl-${p.row.date}`} className="astat-axis-label" x={p.x} y={H - 16} textAnchor="middle">
              {formatShortDate(p.row.date)}
            </text>
          ) : null
        )}

        {hp && (
          <g>
            <line className="astat-crosshair" x1={hp.x} y1={pad.t} x2={hp.x} y2={pad.t + ih} />
            <circle className="astat-point-halo" cx={hp.x} cy={hp.y} r="8" />
            <circle className="astat-point" cx={hp.x} cy={hp.y} r="4" />
          </g>
        )}

        <rect
          x={pad.l}
          y={pad.t}
          width={iw}
          height={ih}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        />
      </svg>

      {hp && (
        <div
          className="astat-tooltip"
          style={{ left: `${(hp.x / W) * 100}%`, top: `${(hp.y / H) * 100}%` }}
        >
          <span className="astat-tooltip-date">{formatLongDate(hp.row.date)}</span>
          <span className="astat-tooltip-value">
            {isDuration ? formatDurationShort(hp.row[metric]) : `${hp.row.tasks_confirmed} tâche(s)`}
          </span>
        </div>
      )}
    </div>
  );
}

export function StatusDonut({ byStatus }) {
  const [hover, setHover] = useState(null);
  const entries = STATUS_ORDER.map((key) => ({ key, ...STATUS_INFO[key], value: byStatus[key] || 0 }));
  const total = entries.reduce((sum, e) => sum + e.value, 0);

  const r = 52;
  const circ = 2 * Math.PI * r;
  const gap = total > 0 ? 4 : 0;

  let offset = 0;
  const segments = entries
    .filter((e) => e.value > 0)
    .map((e) => {
      const frac = e.value / total;
      const len = Math.max(0, frac * circ - gap);
      const seg = { ...e, dash: len, offset, frac };
      offset += frac * circ;
      return seg;
    });

  return (
    <div className="astat-donut-block">
      <div className="astat-donut">
        <svg viewBox="0 0 140 140" aria-hidden="true">
          <circle className="astat-donut-track" cx="70" cy="70" r={r} />
          {segments.map((seg) => (
            <circle
              key={seg.key}
              cx="70"
              cy="70"
              r={r}
              className="astat-donut-seg"
              stroke={seg.color}
              strokeDasharray={`${seg.dash} ${circ - seg.dash}`}
              strokeDashoffset={-seg.offset}
              style={{
                '--segment-length': seg.dash,
                '--segment-gap': circ - seg.dash,
                '--segment-offset': -seg.offset,
                '--segment-circumference': circ,
                '--segment-delay': `${segments.indexOf(seg) * 70}ms`,
                opacity: hover && hover !== seg.key ? 0.35 : 1,
              }}
              onMouseEnter={() => setHover(seg.key)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${seg.label} : ${seg.value} (${Math.round(seg.frac * 100)}%)`}</title>
            </circle>
          ))}
        </svg>
        <div className="astat-donut-center">
          <AnimatedNumber as="strong" value={total} />
          <span>tâches</span>
        </div>
      </div>

      <ul className="astat-legend">
        {entries.map((e) => (
          <li
            key={e.key}
            className={hover && hover !== e.key ? 'is-dimmed' : ''}
            onMouseEnter={() => setHover(e.key)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="astat-legend-swatch" style={{ background: e.color }} />
            <span className="astat-legend-label">{e.label}</span>
            <span className="astat-legend-value">{e.value}</span>
            <span className="astat-legend-pct">{total > 0 ? Math.round((e.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

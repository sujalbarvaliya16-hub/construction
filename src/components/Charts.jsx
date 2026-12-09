import { useState } from 'react';
import { formatCard, formatValue, monthLabel } from '../utils/format.js';

// Chart values: compact on bars, full in the hover tooltip.
const short = (v, f) => formatCard(v, f);
const full = (v, f) => (f === 'money' ? formatValue(v, 'money') : formatValue(v, f === 'percent' ? 'percent' : 'number'));

function Tip({ children }) {
  return <div className="tip">{children}</div>;
}

function Legend({ labels }) {
  if (!labels) return null;
  return (
    <div className="legend">
      <span><i style={{ background: 'var(--series-1)' }} />{labels[0]}</span>
      <span><i style={{ background: 'var(--series-2)' }} />{labels[1]}</span>
    </div>
  );
}

function Bars({ chart }) {
  const [hover, setHover] = useState(null);
  const items = chart.items.filter((i) => i.value !== 0 || chart.keepOrder);
  const max = chart.max || Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const color = chart.tone === 'negative' ? 'var(--series-2)' : 'var(--series-1)';
  return (
    <div className="hbars">
      {items.map((i, k) => (
        <div key={i.label} className="hbar" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
          <span className="lbl" title={i.label}>{i.label}</span>
          <div className="track">
            <div className="fill" style={{ width: `${(Math.abs(i.value) / max) * 100}%`, background: color, opacity: i.other ? 0.55 : 1 }} />
          </div>
          <span className="val">{short(i.value, chart.format)}</span>
          {hover === k && <Tip><b>{i.label}</b> · {full(i.value, chart.format)}</Tip>}
        </div>
      ))}
    </div>
  );
}

function PairBars({ chart }) {
  const [hover, setHover] = useState(null);
  const items = chart.items.filter((i) => i.a || i.b);
  const max = Math.max(...items.flatMap((i) => [i.a, i.b]), 1);
  return (
    <div className="hbars">
      {items.map((i, k) => (
        <div key={i.label} className="hbar pair" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
          <span className="lbl" title={i.label}>{i.label}</span>
          <div className="track">
            <div className="fill" style={{ width: `${(i.a / max) * 100}%`, background: 'var(--series-1)' }} />
            <div className="fill" style={{ width: `${(i.b / max) * 100}%`, background: 'var(--series-2)' }} />
          </div>
          <span className="val">
            <span>{short(i.a, chart.format)}</span>
            <small>{short(i.b, chart.format)}</small>
          </span>
          {hover === k && (
            <Tip><b>{i.label}</b> · {chart.legend[0]} {full(i.a, chart.format)} · {chart.legend[1]} {full(i.b, chart.format)}</Tip>
          )}
        </div>
      ))}
    </div>
  );
}

function Diverging({ chart }) {
  const [hover, setHover] = useState(null);
  const items = chart.items.filter((i) => i.value !== 0);
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <div className="hbars">
      {items.map((i, k) => (
        <div key={i.label} className="hbar dbar" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
          <span className="lbl" title={i.label}>{i.label}</span>
          <div className="track">
            <div className="half neg">{i.value < 0 && <div className="fill" style={{ width: `${(-i.value / max) * 100}%` }} />}</div>
            <div className="half">{i.value > 0 && <div className="fill" style={{ width: `${(i.value / max) * 100}%` }} />}</div>
          </div>
          <span className={'val ' + (i.value < 0 ? 'neg-val' : '')}>{short(i.value, chart.format)}</span>
          {hover === k && (
            <Tip><b>{i.label}</b> · {i.value >= 0 ? chart.legend[0] : chart.legend[1]} {full(Math.abs(i.value), chart.format)}</Tip>
          )}
        </div>
      ))}
    </div>
  );
}

function Columns({ chart }) {
  const [hover, setHover] = useState(null);
  const items = chart.items;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <>
      <div className="cols">
        {[0.5, 1].map((g) => <div key={g} className="gridline" style={{ bottom: `${g * 90}%` }} />)}
        {items.map((i, k) => (
          <div key={i.ym} className="col" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
            <div className={'bar' + (i.value < 0 ? ' neg' : '')} style={{ height: `${(Math.abs(i.value) / max) * 90}%` }} />
            {hover === k && <Tip><b>{monthLabel(i.ym)}</b> · {full(i.value, chart.format)}</Tip>}
          </div>
        ))}
      </div>
      <div className="col-labels">
        {items.map((i, k) => <span key={i.ym}>{items.length > 8 && k % 2 ? '' : monthLabel(i.ym)}</span>)}
      </div>
    </>
  );
}

export function Chart({ chart }) {
  const empty = !chart.items?.length || chart.items.every((i) => !(i.value || i.a || i.b));
  const legend = chart.kind === 'pair' || (chart.kind === 'diverging' && chart.legend) ? chart.legend : null;
  return (
    <div className="card chart">
      <div className="chart-head">
        <div>
          <h3>{chart.title}</h3>
          {chart.note && <p>{chart.note}</p>}
          {!chart.note && chart.kind === 'columns' && chart.signed && <p>Orange = more paid out than received</p>}
        </div>
        <Legend labels={legend} />
      </div>
      {empty ? (
        <div className="chart-empty">No data for the current filters</div>
      ) : chart.kind === 'pair' ? (
        <PairBars chart={chart} />
      ) : chart.kind === 'diverging' ? (
        <Diverging chart={chart} />
      ) : chart.kind === 'columns' ? (
        <Columns chart={chart} />
      ) : (
        <Bars chart={chart} />
      )}
    </div>
  );
}

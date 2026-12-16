import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { Cell } from './Cells.jsx';
import { formatValue } from '../utils/format.js';

const RIGHT = ['money', 'number', 'percent'];
const WRAP_KEYS = ['description', 'note', 'remarks', 'title', 'project', 'projects', 'party', 'task', 'from', 'sources'];

export default function DataTable({ rows, columns, sort, onSort, totals, startIndex = 0, action }) {
  const hasTotals = totals && Object.keys(totals).length > 0;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th className="idx">#</th>
            {action && <th />}
            {columns.map((c) => {
              const sorted = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  className={(RIGHT.includes(c.type) ? 'right ' : '') + (sorted ? 'sorted' : '')}
                  onClick={() => onSort(c.key)}
                  aria-sort={sorted ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  {c.label}
                  <span className="sort">{sorted ? sort.dir === 'asc' ? <ArrowUp /> : <ArrowDown /> : <ChevronsUpDown />}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="idx num">{startIndex + i + 1}</td>
              {action && <td className="nowrap"><button className="btn btn-sm" onClick={() => action.run(r)}>{action.label}</button></td>}
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={(RIGHT.includes(c.type) ? 'right num ' : '') + (WRAP_KEYS.includes(c.key) ? 'wrap' : 'nowrap')}
                >
                  <Cell col={c} value={r[c.key]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {hasTotals && rows.length > 0 && (
          <tfoot>
            <tr>
              <td className="idx" />
              {action && <td />}
              {columns.map((c, i) => (
                <td key={c.key} className={RIGHT.includes(c.type) ? 'right num' : ''}>
                  {c.key in totals ? (
                    <span className={c.signed && totals[c.key] < 0 ? 'neg-val' : ''}>{formatValue(totals[c.key], c.type)}</span>
                  ) : i === 0 ? 'Total' : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

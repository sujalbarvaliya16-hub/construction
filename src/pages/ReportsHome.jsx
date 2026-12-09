import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ChevronRight, Wallet, Users, TrendingUp, Receipt, ClipboardCheck, Package, FileSearch, Star, HardHat, UserCheck, Landmark, BarChart3 } from 'lucide-react';
import { GROUPS, REPORTS } from '../reports/registry.js';

const ICONS = { Wallet, Users, TrendingUp, Receipt, ClipboardCheck, Package, HardHat, UserCheck, Landmark, BarChart3 };

export default function ReportsHome() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return REPORTS.filter((r) => (group === 'all' || r.group === group) && (!s || (r.title + ' ' + r.description).toLowerCase().includes(s)));
  }, [q, group]);

  const featured = REPORTS.filter((r) => r.featured);
  const showFeatured = !q && group === 'all';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p>{REPORTS.length} reports across money, sites and materials. Open one, filter it, and export to Excel, CSV or PDF.</p>
        </div>
        <label className="search home-search">
          <Search />
          <input className="input" placeholder="Find a report…  e.g. ledger, stock, delay" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </label>
      </div>

      <div className="group-chips">
        <button className={'chip' + (group === 'all' ? ' on' : '')} onClick={() => setGroup('all')}>
          All <span className="count">{REPORTS.length}</span>
        </button>
        {GROUPS.map((g) => (
          <button key={g.id} className={'chip' + (group === g.id ? ' on' : '')} onClick={() => setGroup(g.id)}>
            {g.title} <span className="count">{REPORTS.filter((r) => r.group === g.id).length}</span>
          </button>
        ))}
      </div>

      {showFeatured && (
        <>
          <div className="section-title">Most used</div>
          <div className="featured">
            {featured.map((r) => {
              const Icon = ICONS[GROUPS.find((g) => g.id === r.group).icon];
              return (
                <Link key={r.id} to={`/reports/${r.id}`} className="card feature-card">
                  <div className="feature-icon"><Icon /></div>
                  <div>
                    <h3>{r.title}</h3>
                    <p>{r.description}</p>
                  </div>
                  <Star size={16} className="go" />
                </Link>
              );
            })}
          </div>
          <div className="section-title">All reports</div>
        </>
      )}

      {matches.length === 0 ? (
        <div className="card empty">
          <FileSearch />
          <h3>No report matches “{q}”</h3>
          <p>Try a shorter word, like “party”, “stock” or “invoice”.</p>
        </div>
      ) : (
        <div className="groups">
          {GROUPS.map((g) => {
            const list = matches.filter((r) => r.group === g.id);
            if (!list.length) return null;
            const Icon = ICONS[g.icon];
            return (
              <section key={g.id} className="card group-card">
                <div className="group-head">
                  <div className="feature-icon"><Icon /></div>
                  <div>
                    <h2>{g.title}</h2>
                    <p>{g.description}</p>
                  </div>
                  <span className="pill count">{list.length}</span>
                </div>
                {list.map((r) => (
                  <Link key={r.id} to={`/reports/${r.id}`} className="report-link">
                    <div>
                      <div className="report-title">{r.title}</div>
                      <div className="report-desc">{r.description}</div>
                    </div>
                    <ChevronRight className="go" />
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { ledgerRows, balanceStatus, partyBalances } from '../common.js';
import { sum, groupSum, groupPair } from '../engine.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const TABLES = ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'];

const ledgerFilters = [
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'party', label: 'Party', type: 'select' },
  { key: 'party_type', label: 'Party type', type: 'select' },
  { key: 'project', label: 'Project', type: 'select' },
  { key: 'txn_type', label: 'Entry type', type: 'select' },
  { key: 'party_id', label: 'Party ID', type: 'select' },
  { key: 'cost_code', label: 'Cost code', type: 'select' },
];

function closingCards(rows) {
  const bal = Object.values(partyBalances(rows));
  const recv = bal.filter((b) => b > 0.5), pay = bal.filter((b) => b < -0.5);
  return [
    { label: 'Debit', value: sum(rows, 'debit'), format: 'money', note: `${rows.filter((r) => r.debit).length} entries` },
    { label: 'Credit', value: sum(rows, 'credit'), format: 'money', note: `${rows.filter((r) => r.credit).length} entries` },
    { label: 'You will receive', value: recv.reduce((s, b) => s + b, 0), format: 'money', tone: 'positive', note: `from ${recv.length} parties` },
    { label: 'You have to pay', value: -pay.reduce((s, b) => s + b, 0), format: 'money', tone: 'negative', note: `to ${pay.length} parties` },
  ];
}

function balanceChart(rows) {
  const m = partyBalances(rows);
  const items = Object.entries(m)
    .map(([label, value]) => ({ label, value }))
    .filter((i) => Math.abs(i.value) > 0.5)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 10);
  return { title: 'Biggest balances', note: 'Right: they owe you · Left: you owe them', kind: 'diverging', format: 'money', legend: ['To receive', 'To pay'], items };
}

export const partyReports = [
  {
    id: 'party-ledger',
    group: 'parties',
    featured: true,
    title: 'Party Ledger',
    description: 'Every debit and credit with a party, with running balance.',
    tables: TABLES,
    build: ledgerRows,
    columns: [
      col('date', 'Date', 'date'), col('party', 'Party'), col('party_type', 'Party type'), col('party_id', 'Party ID', 'text', { hidden: true }),
      col('project', 'Project'), col('txn_type', 'Entry type'), col('txn_no', 'Ref no.'), col('description', 'Description'),
      col('document_no', 'Document no.', 'text', { hidden: true }), col('cost_code', 'Cost code', 'text', { hidden: true }),
      col('created_by', 'Created by', 'text', { hidden: true }), col('debit', 'Debit', 'money', { total: true }), col('credit', 'Credit', 'money', { total: true }),
      col('balance', 'Running balance', 'money', { signed: true }),
    ],
    filters: ledgerFilters,
    defaultSort: { key: 'date', dir: 'asc' },
    note: 'Balance above zero = the party owes you. Below zero = you owe the party. Pick one party to read the running balance line by line.',
    cards: closingCards,
    charts: (rows) => [
      balanceChart(rows),
      { title: 'Debit vs credit by entry type', kind: 'pair', format: 'money', legend: ['Debit', 'Credit'], items: groupPair(rows, 'txn_type', 'debit', 'credit', 10) },
    ],
  },
  {
    id: 'all-party-balances',
    group: 'parties',
    title: 'All Party Balances',
    description: 'One line per party: how much they owe you or you owe them.',
    tables: TABLES,
    build: ledgerRows,
    columns: [col('date', 'Date', 'date'), col('party', 'Party'), col('debit', 'Debit', 'money'), col('credit', 'Credit', 'money')],
    filters: ledgerFilters.slice(0, 4),
    summary: {
      label: 'Party balances',
      group: (r) => r.party,
      fields: (g) => {
        const bal = sum(g, 'debit') - sum(g, 'credit');
        return { party: g[0].party, party_id: g[0].party_id, party_type: g[0].party_type, entries: g.length, debit: sum(g, 'debit'), credit: sum(g, 'credit'), balance: bal, status: balanceStatus(bal) };
      },
      columns: [
        col('party', 'Party'), col('party_id', 'Party ID'), col('party_type', 'Type'), col('entries', 'Entries', 'number'),
        col('debit', 'Debit', 'money', { total: true }), col('credit', 'Credit', 'money', { total: true }),
        col('balance', 'Balance', 'money', { total: true, signed: true }), col('status', 'Status', 'status'),
      ],
      defaultSort: { key: 'balance', dir: 'desc' },
    },
    cards: closingCards,
    charts: (rows) => [balanceChart(rows), { title: 'Parties by type', kind: 'bars', format: 'number', items: groupSum(Object.values(Object.fromEntries(rows.map((r) => [r.party, r]))), 'party_type') }],
  },
  {
    id: 'project-party-balance',
    group: 'parties',
    title: 'Project level Party Balance Report',
    description: 'Party balances split by project.',
    tables: TABLES,
    build: (d) => ledgerRows(d).filter((r) => r.project),
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('party', 'Party'), col('debit', 'Debit', 'money'), col('credit', 'Credit', 'money')],
    filters: [ledgerFilters[0], ledgerFilters[3], ledgerFilters[1], ledgerFilters[2]],
    summary: {
      label: 'Project × party balances',
      group: (r) => r.project + '|' + r.party,
      fields: (g) => {
        const bal = sum(g, 'debit') - sum(g, 'credit');
        return { project: g[0].project, party: g[0].party, party_type: g[0].party_type, debit: sum(g, 'debit'), credit: sum(g, 'credit'), balance: bal, status: balanceStatus(bal) };
      },
      columns: [
        col('project', 'Project'), col('party', 'Party'), col('party_type', 'Type'), col('debit', 'Debit', 'money', { total: true }),
        col('credit', 'Credit', 'money', { total: true }), col('balance', 'Balance', 'money', { total: true, signed: true }), col('status', 'Status', 'status'),
      ],
      defaultSort: { key: 'project', dir: 'asc' },
    },
    cards: closingCards,
    charts: (rows) => {
      const per = {};
      rows.forEach((r) => {
        const k = r.project;
        per[k] = per[k] || {};
        per[k][r.party] = (per[k][r.party] || 0) + r.debit - r.credit;
      });
      const items = Object.entries(per).map(([label, m]) => {
        const v = Object.values(m);
        return { label, a: v.filter((b) => b > 0).reduce((s, b) => s + b, 0), b: -v.filter((b) => b < 0).reduce((s, b) => s + b, 0) };
      });
      return [{ title: 'To receive vs to pay by project', kind: 'pair', format: 'money', legend: ['To receive', 'To pay'], items }];
    },
  },
];

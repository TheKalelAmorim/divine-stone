import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { stageOf, daysLeft } from '../lib/quotes';
import { Segmented, PageHead, List, Row, money } from '../ui';

type Filter = 'open' | 'won' | 'all';
const FILTERS: { v: Filter; label: string }[] = [{ v: 'open', label: 'Open' }, { v: 'won', label: 'Won' }, { v: 'all', label: 'All' }];

export function QuotesScreen({ open }: { open: (id: string) => void }) {
  const { jobs, clients, settings } = useStore();
  const [filter, setFilter] = useState<Filter>('open');

  const rows = jobs
    .map(j => ({ j, stage: stageOf(j.status), total: quoteFor(j, settings).totalPrice }))
    .filter(r => filter === 'all' || (filter === 'won' ? r.stage === 'won' : r.stage !== 'won'))
    .sort((a, b) => b.j.createdAt.localeCompare(a.j.createdAt));

  const note = (j: typeof rows[number]['j']) => {
    const d = stageOf(j.status) === 'sent' ? daysLeft(j) : null;
    return d === null ? j.status : d < 0 ? 'Sent · expired' : `Sent · ${d}d left`;
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-8">
      <PageHead title="Quotes" />
      <Segmented value={filter} onChange={setFilter} options={FILTERS} />
      <List empty="No quotes here.">
        {rows.map(({ j, total }) => (
          <Row key={j.id} onClick={() => open(j.id)} title={j.title}
            sub={[clients.find(c => c.id === j.clientId)?.name, note(j)].filter(Boolean).join(' · ')}
            right={money(total)} />
        ))}
      </List>
    </div>
  );
}

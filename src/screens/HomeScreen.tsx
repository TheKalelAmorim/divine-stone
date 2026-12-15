import { useMemo } from 'react';
import { useStore } from '../store';
import { dashboard } from '../lib/dashboard';
import { Btn, PageHead, Section, List, Row, money } from '../ui';

const short = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function HomeScreen({ openJob, newQuote }: { openJob: (id: string, step: 'send' | 'details' | 'draw') => void; newQuote: () => void }) {
  const { jobs, settings } = useStore();
  const d = useMemo(() => dashboard(jobs, settings), [jobs, settings]);

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-8">
      <PageHead title="Home" action={<Btn kind="primary" className="shrink-0" onClick={newQuote}>New quote</Btn>} />

      <List>
        <Row title="Won this month" right={<span id="h-won">{money(d.wonThisMonth.total)}</span>} />
        <Row title="Owed to you" right={<span id="h-owed">{money(d.owed)}</span>} />
        <Row title="Waiting on clients" right={<span id="h-waiting">{money(d.waiting.total)}</span>} />
      </List>

      <Section title="Needs attention">
        <List empty="All caught up.">
          {d.attention.slice(0, 5).map((a, i) => <Row key={a.job.id + i} title={a.job.title} sub={a.text} onClick={() => openJob(a.job.id, a.open)} />)}
        </List>
      </Section>

      <Section title="Upcoming installs">
        <List empty="No install dates set.">
          {d.installs.slice(0, 5).map(({ j, date }) => <Row key={j.id} title={j.title} right={<span className="text-slate-500">{short(date)}</span>} onClick={() => openJob(j.id, 'details')} />)}
        </List>
      </Section>
    </div>
  );
}

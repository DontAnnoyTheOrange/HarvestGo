import Link from 'next/link';

export function RecordTabs({ active }: { active: 'harvests' | 'sales' }) {
  const tabs = [
    { href: '/harvests', label: 'Harvests', key: 'harvests' as const },
    { href: '/sales', label: 'Sales', key: 'sales' as const },
  ];

  return (
    <nav aria-label="Harvest and sales records" className="flex w-fit gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? 'page' : undefined}
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${active === tab.key ? 'bg-soft-green text-leaf-900' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

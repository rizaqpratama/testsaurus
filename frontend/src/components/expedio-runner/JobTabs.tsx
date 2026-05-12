'use client';

interface JobTabsProps {
  activeTab: 'home' | 'artifacts';
  setActiveTab: (tab: 'home' | 'artifacts') => void;
  allureUrl?: string | null;
}

export default function JobTabs({ activeTab, setActiveTab, allureUrl }: JobTabsProps) {
  return (
    <div className="mb-5">
      <ul className="mt-3 flex flex-wrap border-b border-[var(--hairline)]">
        <li>
          <button
            onClick={() => setActiveTab('home')}
            className={`block border border-transparent px-3.5 py-2 text-[var(--body-sm)] hover:text-[var(--primary)] ${
              activeTab === 'home' ? 'border-b-[var(--primary)] text-[var(--primary)]' : 'text-[var(--muted)]'
            }`}
          >
            Test Cases
          </button>
        </li>
        <li>
          <button
            onClick={() => setActiveTab('artifacts')}
            className={`block border border-transparent px-3.5 py-2 text-[var(--body-sm)] hover:text-[var(--primary)] ${
              activeTab === 'artifacts' ? 'border-b-[var(--primary)] text-[var(--primary)]' : 'text-[var(--muted)]'
            } ${!allureUrl ? 'cursor-not-allowed opacity-50' : ''}`}
            disabled={!allureUrl}
          >
            Artifacts
          </button>
        </li>
      </ul>
    </div>
  );
}

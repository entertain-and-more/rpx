import { setLang, useLang, type Lang } from '../i18n';

const OPTIONS: Array<{ id: Lang; label: string; name: string }> = [
  { id: 'de', label: 'DE', name: 'Deutsch' },
  { id: 'en', label: 'EN', name: 'English' },
];

export function LanguageSwitch() {
  const lang = useLang();
  return (
    <div
      role="group"
      aria-label="Sprache / Language"
      className="flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5"
    >
      {OPTIONS.map(({ id, label, name }) => (
        <button
          key={id}
          type="button"
          lang={id}
          title={name}
          aria-pressed={lang === id}
          onClick={() => setLang(id)}
          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
            lang === id
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

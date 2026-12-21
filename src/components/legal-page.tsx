import Link from 'next/link';

export type LegalSection = { title: string; points: string[] };

export function LegalPage({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-12 sm:px-6">
      <Link href="/landing" className="text-sm text-primary hover:underline">
        ← Back to Kilrun
      </Link>
      <h1 className="mt-4 text-4xl font-black tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">Last updated {updated}</p>
      <p className="mt-6 leading-relaxed text-slate-300">{intro}</p>
      {sections.map((section) => (
        <section key={section.title} className="mt-8">
          <h2 className="text-xl font-bold">{section.title}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-slate-300">
            {section.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
      <nav className="mt-12 flex gap-4 border-t border-slate-700/50 pt-4 text-sm text-slate-400">
        <Link href="/privacy" className="hover:text-primary">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-primary">
          Terms
        </Link>
      </nav>
    </main>
  );
}

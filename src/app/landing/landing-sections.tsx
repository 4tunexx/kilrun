import { Card, CardContent } from '@/components/ui/card';
import { Gamepad2 } from 'lucide-react';
import { KILRUN_MODE_INFO, KILRUN_MODES } from '@/lib/game-modes';

const STEPS = [
  {
    title: 'Sign in with Steam',
    body: 'Your Steam account is your Kilrun account. No new password to remember.',
  },
  {
    title: 'Pick a mode',
    body: 'Queue solo or bring a party, then finish daily missions for XP while you play.',
  },
  {
    title: 'Climb the ranks',
    body: 'Level up, unlock cosmetics and, with Premium, play Ranked for Killrun Points.',
  },
];

export function LandingModes() {
  return (
    <section aria-labelledby="landing-modes" className="w-full mb-24">
      <h2
        id="landing-modes"
        className="text-3xl font-bold flex items-center justify-center gap-2 mb-8"
      >
        <Gamepad2 className="text-primary" />
        Game Modes
      </h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {KILRUN_MODES.map((id) => {
          const mode = KILRUN_MODE_INFO[id];
          return (
            <Card
              key={id}
              className={`bg-gradient-to-br ${mode.accentClass} backdrop-blur-md border shadow-lg h-full`}
            >
              <CardContent className="pt-6 space-y-3">
                <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${mode.badgeClass}`}>
                  {mode.players}
                </span>
                <h3 className="text-xl font-bold">{mode.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{mode.description}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export function LandingSteps() {
  return (
    <section aria-labelledby="landing-steps" className="w-full mb-24">
      <h2 id="landing-steps" className="text-3xl font-bold text-center mb-8">
        How to start
      </h2>
      <ol className="grid gap-6 md:grid-cols-3">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="rounded-lg border border-slate-700/50 bg-slate-800/60 backdrop-blur-md p-6"
          >
            <span className="text-4xl font-black text-primary">{i + 1}</span>
            <h3 className="mt-2 text-lg font-bold">{step.title}</h3>
            <p className="mt-1 text-sm text-slate-400">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

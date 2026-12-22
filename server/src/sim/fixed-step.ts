/**
 * Turns a timer's real elapsed time into whole simulation ticks.
 *
 * Stepping once per timer callback ties game speed to the timer: Node on
 * Windows fires a 50 ms interval every ~62 ms, so matches ran 20% slow.
 */
export function fixedStep(stepMs: number, step: () => void): (deltaMs: number) => void {
  let owed = 0;
  return (deltaMs) => {
    // After a long stall, drop the backlog rather than fast-forwarding everyone.
    owed = Math.min(owed + deltaMs, stepMs * 5);
    while (owed >= stepMs) {
      owed -= stepMs;
      step();
    }
  };
}

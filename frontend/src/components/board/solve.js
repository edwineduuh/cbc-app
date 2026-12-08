/* The fewest moves that finish a lesson exercise (breadth-first search over
   the exercise's own moves). Used to set "do it in N moves" targets, and by
   checks that every exercise can be solved. null = not found within the cap. */
export function shortest(step, cap = 9, limit = 40000) {
  let frontier = [step.start];
  const seen = new Set([JSON.stringify(step.start)]);
  for (let d = 1; d <= cap; d++) {
    const next = [];
    for (const s of frontier) {
      for (const mv of step.moves(s)) {
        const t = step.play(s, mv);
        if (step.done(t)) return d;
        if (step.fail(t)) continue;
        const k = JSON.stringify(t);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push(t);
        if (seen.size > limit) return null;
      }
    }
    if (!next.length) return null;
    frontier = next;
  }
  return null;
}

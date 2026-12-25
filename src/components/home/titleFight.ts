import type { DriverStanding, Race, SeasonRoundResults } from '@shared/schemas';

export interface TurningPoint {
  round: number;
  endRound?: number;
  label: string;
  headline: string;
  detail: string;
  driverCode: string;
  color: string;
}

/**
 * Computes factual championship turning points directly from real round-by-round
 * classifications and sprint-adjusted cumulative points. Zero invented narrative.
 */
export function deriveTurningPoints(
  rounds: SeasonRoundResults[],
  standings: DriverStanding[],
  calendar: Race[] = []
): TurningPoint[] {
  const sorted = [...rounds].filter((r) => r.results.length > 0).sort((a, b) => a.round - b.round);
  const leader = standings[0];
  const runnerUp = standings[1];
  if (sorted.length === 0 || !leader) return [];

  const points: TurningPoint[] = [];
  const sprintRounds = new Set(calendar.filter((r) => r.hasSprint).map((r) => r.round));

  // 1) Opening round winner
  const r1 = sorted[0]!;
  const r1Winner = r1.results[0];
  if (r1Winner) {
    points.push({
      round: r1.round,
      label: `R${String(r1.round).padStart(2, '0')}`,
      headline: `${r1Winner.driver.familyName} takes the opener`,
      detail: `${r1.raceName} · ${r1Winner.constructor.shortName}`,
      driverCode: r1Winner.driver.code,
      color: r1Winner.constructor.color,
    });
  }

  // 2) Longest consecutive GP win streak by the champion
  let bestStart = 0;
  let bestEnd = -1;
  let curStart = -1;
  for (let i = 0; i < sorted.length; i += 1) {
    const won = sorted[i]!.results[0]?.driver.id === leader.driver.id;
    if (won) {
      if (curStart === -1) curStart = i;
      if (i - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = i;
      }
    } else {
      curStart = -1;
    }
  }
  const streakLen = bestEnd - bestStart + 1;
  if (streakLen >= 3) {
    const startR = sorted[bestStart]!;
    const endR = sorted[bestEnd]!;
    points.push({
      round: startR.round,
      endRound: endR.round,
      label: `R${String(startR.round).padStart(2, '0')}–R${String(endR.round).padStart(2, '0')}`,
      headline: `${streakLen} straight victories for ${leader.driver.familyName}`,
      detail: `${startR.raceName.replace(' Grand Prix', '')} through ${endR.raceName.replace(' Grand Prix', '')}`,
      driverCode: leader.driver.code,
      color: leader.constructor.color,
    });
  }

  // 3) Champion's first zero-score GP round after winning
  if (bestEnd >= 0) {
    const dip = sorted
      .slice(bestEnd + 1)
      .find((r) => {
        const res = r.results.find((entry) => entry.driver.id === leader.driver.id);
        return res && res.points === 0;
      });
    if (dip) {
      const dipRes = dip.results.find((entry) => entry.driver.id === leader.driver.id);
      const dipWinner = dip.results[0];
      points.push({
        round: dip.round,
        label: `R${String(dip.round).padStart(2, '0')}`,
        headline: `${leader.driver.familyName} misses the points`,
        detail: `${dip.raceName}${dipRes ? ` (P${dipRes.position})` : ''}${dipWinner ? ` · ${dipWinner.driver.familyName} wins` : ''}`,
        driverCode: dipWinner?.driver.code ?? leader.driver.code,
        color: dipWinner?.constructor.color ?? leader.constructor.color,
      });
    }
  }

  // 4) Runner-up's strongest 6-round win burst (if >= 3 wins in window)
  if (runnerUp && sorted.length >= 6) {
    let bestWins = 0;
    let bestWinStart = 0;
    let bestWinEnd = 0;
    for (let i = 0; i <= sorted.length - 6; i += 1) {
      let wins = 0;
      for (let j = i; j < i + 6; j += 1) {
        if (sorted[j]!.results[0]?.driver.id === runnerUp.driver.id) wins += 1;
      }
      if (wins > bestWins) {
        bestWins = wins;
        bestWinStart = i;
        bestWinEnd = i + 5;
      }
    }
    if (bestWins >= 3) {
      // Tighten start/end to actual first and last win inside the window
      let firstWin = bestWinStart;
      while (firstWin < bestWinEnd && sorted[firstWin]!.results[0]?.driver.id !== runnerUp.driver.id) {
        firstWin += 1;
      }
      let lastWin = bestWinEnd;
      while (lastWin > firstWin && sorted[lastWin]!.results[0]?.driver.id !== runnerUp.driver.id) {
        lastWin -= 1;
      }
      const span = lastWin - firstWin + 1;
      points.push({
        round: sorted[firstWin]!.round,
        endRound: sorted[lastWin]!.round,
        label: `R${String(sorted[firstWin]!.round).padStart(2, '0')}–R${String(sorted[lastWin]!.round).padStart(2, '0')}`,
        headline: `${runnerUp.driver.familyName} wins ${bestWins} in ${span} rounds`,
        detail: `${sorted[firstWin]!.raceName.replace(' Grand Prix', '')} to ${sorted[lastWin]!.raceName.replace(' Grand Prix', '')}`,
        driverCode: runnerUp.driver.code,
        color: runnerUp.constructor.color,
      });
    }
  }

  // 5) Mathematical clinching round (computed from sprint-adjusted pointsHistory)
  if (
    runnerUp &&
    leader.pointsHistory.length === sorted.length &&
    runnerUp.pointsHistory.length === sorted.length
  ) {
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const gap = (leader.pointsHistory[i] ?? 0) - (runnerUp.pointsHistory[i] ?? 0);
      let maxRemaining = 0;
      for (let j = i + 1; j < sorted.length; j += 1) {
        maxRemaining += 25 + (sprintRounds.has(sorted[j]!.round) ? 8 : 0);
      }
      if (gap > maxRemaining) {
        const clinchRound = sorted[i]!;
        points.push({
          round: clinchRound.round,
          label: `R${String(clinchRound.round).padStart(2, '0')}`,
          headline: `${leader.driver.familyName} clinches the title`,
          detail: `${clinchRound.raceName} · +${gap} pt lead, ${maxRemaining} available`,
          driverCode: leader.driver.code,
          color: leader.constructor.color,
        });
        break;
      }
    }
  }

  return points.sort((a, b) => a.round - b.round);
}

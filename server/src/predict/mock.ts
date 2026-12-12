import type {
  PredictionEntry,
  PredictionProvider,
  PredictionRequest,
  PredictionResult,
} from '../../../shared/src/prediction';
import { PREDICTION_SCHEMA_VERSION } from '../../../shared/src/prediction';

/**
 * Deterministic baseline provider.
 *
 * It is NOT a trained model: it is a transparent, reproducible heuristic so the
 * product can ship before the real model exists. Every response is labelled
 * `isMock: true` and the UI states it plainly.
 */

const POINTS_BY_POSITION = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalise(values: number[]): number[] {
  const max = Math.max(...values, 1);
  return values.map((value) => value / max);
}

function formScore(recentForm: number[]): number {
  if (recentForm.length === 0) return 0.45;
  const average = recentForm.reduce((total, position) => total + position, 0) / recentForm.length;
  return clamp((21 - average) / 20, 0, 1);
}

function gridScore(gridPosition: number | null): number {
  if (gridPosition === null || gridPosition <= 0) return 0.5;
  return clamp((21 - gridPosition) / 20, 0, 1);
}

function expectedPointsFor(expectedPosition: number): number {
  // Points assume a finishing distribution centred on the expected position.
  const sigma = 3.4;
  let weighted = 0;
  let mass = 0;
  for (let position = 1; position <= 10; position += 1) {
    const exponent = -((position - expectedPosition) ** 2) / (2 * sigma ** 2);
    const weight = Math.exp(exponent);
    weighted += (POINTS_BY_POSITION[position - 1] ?? 0) * weight;
    mass += weight;
  }
  return mass > 0 ? Math.round((weighted / mass) * 10) / 10 : 0;
}

export function createMockProvider(modelVersion = 'baseline-0.1.0'): PredictionProvider {
  return {
    id: 'mock',
    label: 'Baseline heuristic (not a trained model)',
    isMock: true,
    isConfigured: () => true,

    predict: async (request: PredictionRequest): Promise<PredictionResult> => {
      const { drivers } = request;
      const normalisedPoints = normalise(drivers.map((driver) => driver.points));
      const normalisedWins = normalise(drivers.map((driver) => driver.wins));

      const scores = drivers.map((driver, index) => {
        const points = normalisedPoints[index] ?? 0;
        const wins = normalisedWins[index] ?? 0;
        const form = formScore(driver.recentForm);
        const grid = gridScore(driver.gridPosition);
        return clamp(points * 0.5 + wins * 0.15 + form * 0.2 + grid * 0.15, 0.001, 1);
      });

      const sharp = scores.map((score) => score ** 1.9);
      const contrast = 4.5;
      const weights = sharp.map((score) => Math.exp(score * contrast));
      const weightSum = weights.reduce((total, weight) => total + weight, 0) || 1;

      const scored = drivers
        .map((driver, index) => ({
          driver,
          strength: scores[index] ?? 0,
          winProbability: (weights[index] ?? 0) / weightSum,
        }))
        .sort((a, b) => b.winProbability - a.winProbability);

      const entries: PredictionEntry[] = scored.map((entry, index) => {
        const expectedPosition = index + 1;
        const podiumProbability = clamp(
          entry.winProbability * 1.9 + (1 - (expectedPosition - 1) / Math.max(drivers.length, 1)) * 0.22,
          entry.winProbability,
          0.97
        );
        const pointsProbability = clamp(podiumProbability + 0.22, 0, 0.99);
        const confidence = clamp(0.28 + entry.strength * 0.42 + (request.drivers[0]?.recentForm.length ?? 0) * 0.02, 0.2, 0.85);

        return {
          driverId: entry.driver.driverId,
          driverNumber: entry.driver.driverNumber,
          code: entry.driver.code,
          expectedPosition,
          winProbability: Math.round(entry.winProbability * 1000) / 1000,
          podiumProbability: Math.round(podiumProbability * 1000) / 1000,
          pointsProbability: Math.round(pointsProbability * 1000) / 1000,
          expectedPoints: expectedPointsFor(expectedPosition),
          confidence: Math.round(confidence * 1000) / 1000,
        };
      });

      const overallConfidence =
        entries.length > 0
          ? Math.round((entries.reduce((total, entry) => total + entry.confidence, 0) / entries.length) * 1000) / 1000
          : 0;

      return {
        schemaVersion: PREDICTION_SCHEMA_VERSION,
        modelVersion,
        provider: 'mock',
        isMock: true,
        generatedAt: new Date().toISOString(),
        target: request.target,
        season: request.season,
        round: request.round,
        entries,
        overallConfidence,
        notes: [
          'Baseline heuristic derived from championship points, wins, recent form and grid position.',
          'This is not a trained model: treat the numbers as a placeholder for the real predictor.',
        ],
      };
    },
  };
}

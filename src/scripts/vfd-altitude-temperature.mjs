/**
 * Simplified ABB ACH580-01 altitude/temperature screening calculation.
 * Percentage-point values are retained at full precision.
 */
export function calcAltitudeTemperature(h, t, rated) {
  if (![h, t, rated].every(Number.isFinite) || h < 0 || h > 4000 || t < 20 || t > 40 || rated <= 0) {
    throw new RangeError('Outside educational calculator domain');
  }

  const altitudePenaltyPP = Math.max(0, (h - 1000) / 100);
  const potentialCreditPP = 1.5 * (40 - t);
  const appliedCreditPP = Math.min(altitudePenaltyPP, potentialCreditPP);
  const netPenaltyPP = Math.max(0, altitudePenaltyPP - appliedCreditPP);
  const factor = 1 - netPenaltyPP / 100;
  const availableA = rated * factor;
  const thresholdC = 40 - Math.max(0, h - 1000) / 150;

  return {
    altitudePenaltyPP,
    potentialCreditPP,
    appliedCreditPP,
    netPenaltyPP,
    factor,
    availableA,
    thresholdC,
  };
}

export function pressureStatus(pressureKPa) {
  if (pressureKPa === undefined || pressureKPa === null || pressureKPa === '') return 'unknown';
  const value = Number(pressureKPa);
  if (!Number.isFinite(value) || value <= 0) return 'invalid';
  return value >= 70 && value <= 106 ? 'in-range' : 'out-of-range';
}

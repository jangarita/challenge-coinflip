import { describe, expect, it } from 'vitest';
import { easeInOut, faceAt, frameAt, planFlip, skipPose } from './flip.ts';
import type { Pick } from './protocol.ts';

const RESULTS: Pick[] = ['heads', 'tails'];

/** The starting angles the plan has to survive: past the origin, and past a full turn. */
const START_ANGLES = Array.from({ length: 41 }, (_, step) => (step - 20) * (Math.PI / 4));

/** Where an angle rests, as a remainder of a full turn. */
function poseOf(angle: number): number {
  const remainder = angle % (Math.PI * 2);
  return remainder < 0 ? remainder + Math.PI * 2 : remainder;
}

describe('the flip plan', () => {
  it('lands on the Result from every starting angle', () => {
    for (const startAngle of START_ANGLES) {
      for (const result of RESULTS) {
        const plan = planFlip(startAngle, result);

        expect(faceAt(plan.targetAngle)).toBe(result);
        expect(poseOf(plan.targetAngle)).toBeCloseTo(result === 'heads' ? 0 : Math.PI, 9);
      }
    }
  });

  it('always moves the coin forward, by at least half a turn', () => {
    for (const startAngle of START_ANGLES) {
      for (const result of RESULTS) {
        const plan = planFlip(startAngle, result);

        expect(plan.targetAngle).toBeGreaterThan(plan.startAngle);
        expect(plan.halfTurns).toBeGreaterThanOrEqual(1);
        expect(plan.halfTurns).toBeLessThan(3);
      }
    }
  });

  it('takes a path that never goes backwards', () => {
    for (const startAngle of START_ANGLES) {
      for (const result of RESULTS) {
        const plan = planFlip(startAngle, result);

        let previous = plan.startAngle;
        for (let step = 1; step <= 20; step++) {
          const progress = step / 20;
          const angle =
            plan.startAngle + (plan.targetAngle - plan.startAngle) * easeInOut(progress);

          expect(angle).toBeGreaterThan(previous);
          previous = angle;
        }
      }
    }
  });

  it('lands on the same face when the playback is skipped', () => {
    for (const startAngle of START_ANGLES) {
      for (const result of RESULTS) {
        const landing = planFlip(startAngle, result);
        // The player taps the stage while the coin is still moving.
        const skipped = skipPose(startAngle + 0.4, result);

        // The skip changes the duration, never the face the coin comes to rest on.
        expect(faceAt(skipped)).toBe(result);
        expect(faceAt(skipped)).toBe(faceAt(landing.targetAngle));
        expect(poseOf(skipped)).toBeCloseTo(poseOf(landing.targetAngle), 9);
      }
    }
  });
});

describe('frameAt', () => {
  it('maps resting poses and edges to the expected spritesheet frames', () => {
    expect(frameAt(0)).toBe(0);
    expect(frameAt(Math.PI * 2)).toBe(0);
    expect(frameAt(-Math.PI * 2)).toBe(0);
    expect(frameAt(Math.PI)).toBe(8);
    expect(frameAt(-Math.PI)).toBe(8);
    expect(frameAt(Math.PI / 2)).toBe(4);
    expect(frameAt((Math.PI * 3) / 2)).toBe(4);
    expect(frameAt(Math.PI * 2 - 0.01)).toBe(0);
  });
});

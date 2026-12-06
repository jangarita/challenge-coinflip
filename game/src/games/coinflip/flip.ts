/**
 * The flip plan: where the coin comes to rest.
 *
 * The Result comes from the server, and the plan is derived from it before the landing
 * starts, so the coin can never come to rest on a face the server did not decide. The coin
 * rests on a pose, heads at zero and tails half a turn from it, and the plan picks the next
 * pose of that face ahead of the coin: both faces are reachable from any angle.
 */
import type { Pick } from './protocol.ts';

/** A full turn, in radians. */
const TURN = Math.PI * 2;

/** The pose each face rests in. */
const POSE: Record<Pick, number> = { heads: 0, tails: Math.PI };

export type FlipPlan = {
  /** Where the coin is now, in radians. */
  startAngle: number;
  /** Where it comes to rest, in radians. */
  targetAngle: number;
  /** How many half turns the landing makes. */
  halfTurns: number;
};

/**
 * The landing plan: from the angle the coin is at, the pose it comes to rest on.
 *
 * The pose is at least half a turn ahead, so the landing is always a visible tumble, and at
 * most a turn and a half ahead, so the coin never spins for longer than it has to.
 */
export function planFlip(startAngle: number, result: Pick): FlipPlan {
  const pose = POSE[result];
  const turns = Math.ceil((startAngle - pose + Math.PI) / TURN);
  const targetAngle = pose + turns * TURN;

  return { startAngle, targetAngle, halfTurns: (targetAngle - startAngle) / Math.PI };
}

/** The face the coin shows at an angle: the front one, or the back one. */
export function faceAt(angle: number): Pick {
  return Math.cos(angle) >= 0 ? 'heads' : 'tails';
}

/**
 * The 16-step rotation cycle across the 15 spritesheet frames: the edge-on frame (4) is
 * shared between both halves of the turn.
 */
const FRAME_CYCLE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 4, 12, 13, 14] as const;

/** The spritesheet frame index for a given tumble angle, in radians. */
export function frameAt(angle: number): number {
  const normalized = ((angle % TURN) + TURN) % TURN;
  const step = Math.round((normalized / TURN) * FRAME_CYCLE.length) % FRAME_CYCLE.length;
  return FRAME_CYCLE[step]!;
}

/**
 * The ease the landing uses: it starts slow, ends slow, and never goes backwards.
 *
 * The coin slows down into its landing instead of stopping dead, and the angle it shows on
 * the way is the angle the plan asked for.
 */
export function easeInOut(progress: number): number {
  return -(Math.cos(Math.PI * progress) - 1) / 2;
}

/**
 * The pose the coin comes to rest on when the player skips the playback.
 *
 * It is the Result's pose, chosen from the angle the coin has at that moment, so a skip
 * lands on the same face a full landing would have landed on.
 */
export function skipPose(angle: number, result: Pick): number {
  return planFlip(angle, result).targetAngle;
}

export type TurnSettings = {
  angle: number;
  cooldownMs: number;
};

export const defaultTurns: TurnSettings = { angle: 18, cooldownMs: 800 };
export const minAngle = 8;
export const maxAngle = 35;
export type PageTurn = "next" | "previous";

export type YawGate = {
  push(relativeYaw: number, now: number, settings: TurnSettings): PageTurn | null;
};

export function createYawGate(): YawGate {
  let previous = 0;
  let approachedPeak = false;
  let lastSample = -Infinity;
  let firedAt = -Infinity;
  let centered = true;

  return {
    push(relativeYaw, now, settings) {
      const threshold = settings.angle * Math.PI / 180;
      if (Math.abs(relativeYaw) <= threshold * 0.45) centered = true;
      if (!centered || now - firedAt < settings.cooldownMs) {
        previous = 0;
        approachedPeak = false;
        return null;
      }

      // Allow one missed frame, but never join samples across a long tracking gap.
      const prior = now - lastSample <= 160 ? previous : 0;
      const sameSide = prior * relativeYaw > 0;
      // A brief peak needs supporting movement on both sides of the peak.
      const flick = approachedPeak && sameSide && Math.abs(prior) >= threshold &&
        Math.abs(relativeYaw) >= threshold * 0.5 && Math.abs(relativeYaw) < Math.abs(prior);
      approachedPeak = sameSide && Math.abs(prior) >= threshold * 0.5 &&
        Math.abs(prior) < Math.abs(relativeYaw);
      previous = relativeYaw;
      lastSample = now;
      const smaller = Math.min(Math.abs(prior), Math.abs(relativeYaw));
      const peak = Math.max(Math.abs(prior), Math.abs(relativeYaw));
      const sustained = sameSide && smaller >= threshold * 0.75 && peak >= threshold;
      if (!sustained && !flick) return null;

      firedAt = now;
      centered = false;
      previous = 0;
      approachedPeak = false;
      return relativeYaw > 0 ? "next" : "previous";
    },
  };
}

export function yawFromTransformationMatrix(data: ArrayLike<number>): number | null {
  if (data.length < 16) return null;
  const yaw = Math.atan2(data[8] ?? 0, data[10] ?? 1);
  return Number.isFinite(yaw) ? yaw : null;
}

type FacePoint = {
  x: number;
  z: number;
};

export function yawFromEyesAndNose(
  subjectRightEye: FacePoint,
  subjectLeftEye: FacePoint,
  nose: { x: number },
): number | null {
  const span = Math.hypot(
    subjectLeftEye.x - subjectRightEye.x,
    subjectLeftEye.z - subjectRightEye.z,
  );
  if (span < 1e-4) return null;
  const midX = (subjectLeftEye.x + subjectRightEye.x) / 2;
  const yaw = Math.atan2(midX - nose.x, span);
  return Number.isFinite(yaw) ? yaw : null;
}

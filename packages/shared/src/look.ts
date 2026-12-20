// Where a player looks, apart from where their body faces. `yaw` turns the body and steers walking. `headYaw` is how far
// the view is turned from it while looking around freely (Left Alt), and `pitch` how far down it looks.

// Furthest the view turns from straight ahead of the body, to either side (neck and shoulders together), and furthest
// up or down, in radians. Under a desk DESK_LOOK applies instead.
export const FREE_LOOK_YAW = 2 * Math.PI / 3;
export const LOOK_PITCH = 1.2;

export type HeadLook = Readonly<{ headYaw: number; pitch: number }>;

const limit = (angle: number, max: number) => Math.min(max, Math.max(-max, angle));
export const limitPitch = (pitch: number) => limit(pitch, LOOK_PITCH);
export const limitLook = ({ headYaw, pitch }: HeadLook): HeadLook =>
  ({ headYaw: limit(headYaw, FREE_LOOK_YAW), pitch: limitPitch(pitch) });

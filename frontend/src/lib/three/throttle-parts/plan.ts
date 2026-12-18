// Measured plan of the WinWing Orion Throttle Base II top and the F-15EX grips, in millimetres.
// x = pilot's right, z = towards the pilot (front of the base is -z), y = up from the desk.
// Panel positions come from the Joystick Diagrams line art (to scale: mounting holes 258 mm apart)
// cross-checked against the official T2 base manual drawing and the author's photos; base size from
// the manual (272 x 165 x 93 mm).

/** mm -> model units (100 mm = 1). */
export const U = 0.01

export const BASE = {
  /** top plate */
  px: 77.5,
  pz: 121.5,
  /** height of the panel surface */
  top: 93,
  /** body below the panel */
  bx: 78.5,
  bz: 122.5,
  /** bottom plate with mounting ears */
  ex: 74,
  ez: 136,
}

/** Front legend strip. */
export const FRONT = { z0: -121.5, z1: -76, row: -102 }

export const TOGGLE_X = {
  launchBar: -60.8,
  hook: -40,
  wingFold: -14,
  ldgGear: 14.5,
  parkBrk: 34.5,
  flap: 57.8,
}

/** Quadrant well. */
export const WELL = {
  frame: { x0: -73.8, x1: 1.6, z0: -72.4, z1: 54 },
  open: { x0: -65, x1: -3, z0: -65.5, z1: 46 },
  floorY: 84,
  inner: { x0: -54, x1: -18, z0: -44, z1: 40 },
  /** lever slots: centre x, half width */
  slotRY: -48,
  slotRX: -24.4,
  slotHalf: 4.5,
}

/** Right-hand column. */
export const RIGHT = {
  x0: 4,
  x1: 76,
  indicator: { x: 23.2, z: -59.4 },
  red: { x: 19.7, z: -32.6 },
  ag: { x: 18.9, z: -9.2 },
  aa: { x: 37.9, z: -9.2 },
  hmd: { x: 59.6, z: -9.2 },
  slider: { x: 50, z0: -70, z1: -28 },
  dial: { x: 50, z0: 10, z1: 51 },
  legendX: 63,
}

/** Aft panels. */
export const AFT = {
  z0: 56.5,
  roll: { x: -61.7, z: 89.5 },
  pitch: { x: -29.6, z: 88.7 },
  adv: { x: -15.8, z: 65.3 },
  hdg: { x: 5, z: 107 },
  crs: { x: 28.4, z: 107 },
  masterArm: { x: 39.7, z: 74 },
  jett: { x: 59.6, z: 74 },
  panelLts: { x: 56.1, z: 107 },
}

/**
 * Printed throttle scale on the right edge of the well frame: z (mm) of each mark. The lever's scale
 * pointer (rig.ts RIG.lever) lines up with these.
 */
export const SCALE = { MAX: -36, MIL: -14, MID: 12, IDLE: 30, OFF: 46 }

/**
 * How much higher the grips stand than first modelled (mm): the speed brake head under the thumb
 * face has to clear the Dial's blade at the OFF stop, as it does on the author's unit. The lever arms
 * get longer by the same rise; rig.ts works the scale angles out from it.
 */
export const GRIP_LIFT = 18

/** Throttle levers and grips (built pose = the aft-most / OFF stop, see rig.ts). */
export const LEVER = {
  pivotY: 40,
  pivotZ: -44,
  /** tilt aft at idle, radians */
  idle: 0.64,
  armLen: 75 + GRIP_LIFT / Math.cos(0.64),
}

export const GRIPS = {
  /** right (inboard) grip: x extent in world at idle, depth, height */
  right: { x0: -52, x1: 34, depth: 74, height: 94 },
  /** left (outboard) grip */
  left: { x0: -123, x1: -54, depth: 72, height: 90, endDepth: 50, endHeight: 70 },
  /** grip bottom height and centre z at idle */
  bottomY: 104 + GRIP_LIFT,
  centreZ: 34,
}

// How things move: soft springs with a small overshoot that settle quickly
// (Motion spec, Main Design File node 194:379). These are starting points,
// tuned on a real iPhone at the end of the motion pass. Nothing here may run
// for half a second or longer: scripts/motion.test.mjs checks it.
export const MotionTokens = {
  spring: {
    // Selection glides, pops and the list entrance: a small overshoot, about 0.45s
    soft: { damping: 18, stiffness: 220, mass: 1 },
    // Press release: quicker, with a slight overshoot back past full size
    snappy: { damping: 25, stiffness: 500, mass: 1 },
  },
  // Buttons and cards shrink to this the instant a finger lands
  pressScale: 0.96,
  // With Reduce Motion on, a press dims instead of shrinking
  pressedOpacity: 0.7,
  duration: {
    // Springs turn into this fade with Reduce Motion on
    fade: 200,
    // A press dims this fast with Reduce Motion on, so it still answers within a frame or two
    pressIn: 80,
    pressOut: 120,
  },
  // A saved heart or bookmark grows to this, then springs back
  popScale: 1.2,
  // Rows float up and fade in, one after another, when a screen first opens
  stagger: {
    step: 40,
    maxItems: 6,
    rise: 12,
  },
  // A skeleton stays hidden this long, so a load that finishes quickly goes
  // straight to the content instead of flashing placeholders first
  skeletonDelay: 300,
  // Longest anything may take, start to settled
  maxDuration: 500,
} as const;

export type SpringName = keyof typeof MotionTokens.spring;

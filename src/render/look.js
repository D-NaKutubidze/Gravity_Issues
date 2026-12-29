/**
 * Who gets the attention. The toys and what they do come first, the roof second,
 * the city last. Everything is relative to full strength; change it here only.
 */
export const LOOK = {
  city: { saturation: 0.42, farContrast: 0.71, farSaturation: 0.9, near: 55, far: 130 }, // measured on screen: colour -20 %, contrast far away -25 %
  roof: { saturation: 0.82 },   // on screen -15 %
  character: { rim: 1.15, contact: 1.2 },
  board: { brightness: 0.8, menu: 0.72 },
};

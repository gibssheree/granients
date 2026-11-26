import type { Modulator, LayerMotion } from '@/engine/motion';
import type { Entry } from '@/engine/types';

/**
 * Motion & Interaction behaviours. Each one changes the selected layer's shared controls (move,
 * scale, rotate, tilt, hue, warp, push, ripple) and gives them motion, so it works on any style.
 * Two of them also add an overlay. Keyframe times assume the default 10-second loop.
 */

const mod = (source: Modulator['source'], amount: number, extra: Partial<Modulator> = {}): Modulator => ({ source, amount, ...extra });
const follow = (smoothing: number, bounce = 0) => ({ smoothing, bounce });

function behaviour(id: string, description: string, motion: LayerMotion, transform: Record<string, number> = {}, extra: Partial<Entry> = {}): Entry {
  return { id: `motion/${id}`, fidelity: 'native', role: 'behaviour', animated: true, description, layers: [], behaviour: { transform, motion }, ...extra };
}

export const entries: Entry[] = [
  behaviour(
    'mouse-following',
    'The layer shrinks to a card that follows the pointer on a soft spring, leaning as it moves.',
    {
      'tf:x': { modulators: [mod('pointerX', 0.22, follow(0.62, 0.25))] },
      'tf:y': { modulators: [mod('pointerY', 0.22, follow(0.62, 0.25))] },
      'tf:tiltX': { modulators: [mod('pointerX', 0.12, follow(0.8))] },
    },
    { scale: 0.55 },
  ),
  behaviour(
    'mouse-parallax',
    'The picture drifts gently against the pointer, as if it sat a little deeper than the screen.',
    {
      'tf:x': { modulators: [mod('pointerX', -0.022, follow(0.75))] },
      'tf:y': { modulators: [mod('pointerY', -0.022, follow(0.75))] },
    },
    { scale: 1.12 },
  ),
  behaviour('cursor-repulsion', 'The picture bulges away from the pointer wherever it goes.', {}, { push: 0.7, reach: 0.26 }),
  behaviour('cursor-attraction', 'The picture is sucked in toward the pointer, like a small whirlpool.', { 'tf:rotate': { modulators: [mod('proximity', 0.01, follow(0.6))] } }, { push: -0.75, reach: 0.3 }),
  behaviour(
    'scroll-based-animation',
    'Scrolling turns and grows the picture.',
    {
      'tf:rotate': { modulators: [mod('scroll', 0.085, follow(0.55))] },
      'tf:scale': { modulators: [mod('scroll', 0.06, follow(0.55))] },
    },
    { scale: 1.45 },
  ),
  behaviour('scroll-parallax', 'Scrolling slides the picture more slowly than the page, for depth.', { 'tf:y': { modulators: [mod('scroll', -0.07, follow(0.5))] } }, { scale: 1.3 }),
  behaviour(
    'infinite-loop-animation',
    'One full turn per loop with a gentle breathing scale, joining up seamlessly at the loop point.',
    {
      'tf:rotate': { modulators: [mod('lfo', 0.5, { shape: 'saw', cycles: 1 })] },
      'tf:scale': { modulators: [mod('lfo', 0.015, { cycles: 2 })] },
    },
    { scale: 1.95 },
  ),
  behaviour(
    'morphing-transitions',
    'The picture melts and re-forms in waves while its colours shift, looping seamlessly.',
    {
      'tf:warp': { modulators: [mod('lfo', 0.85, { shape: 'triangle', cycles: 3 })] },
      'tf:hue': { modulators: [mod('lfo', 0.5, { shape: 'saw', cycles: 1 })] },
    },
    { scale: 1.08 },
  ),
  behaviour(
    'physics-based-motion',
    'A card you can fling: it follows dragging with weight and momentum, swinging and settling.',
    {
      'tf:x': { modulators: [mod('dragX', 0.5, follow(0.55, 0.6))] },
      'tf:y': { modulators: [mod('dragY', 0.5, follow(0.55, 0.6))] },
      'tf:rotate': { modulators: [mod('dragX', 0.06, follow(0.5, 0.7))] },
    },
    { scale: 0.46, rotate: -6 },
  ),
  behaviour(
    'spring-animation',
    'Every click makes the picture pop and wobble on a springy bounce.',
    {
      'tf:scale': { modulators: [mod('click', 0.08, follow(0.45, 0.85))] },
      'tf:rotate': { modulators: [mod('click', 0.012, follow(0.4, 0.9))] },
    },
    { scale: 0.95 },
  ),
  behaviour(
    'elastic-motion',
    'The card snaps from side to side and overshoots like stretched elastic, looping seamlessly.',
    {
      'tf:x': {
        keyframes: [
          { t: 0, value: -0.28, ease: 'elastic' },
          { t: 2.5, value: 0.28, ease: 'elastic' },
          { t: 5, value: -0.28, ease: 'elastic' },
          { t: 7.5, value: 0.28, ease: 'elastic' },
          { t: 10, value: -0.28, ease: 'elastic' },
        ],
      },
    },
    { scale: 0.6 },
  ),
  behaviour(
    'magnetic-interaction',
    'The card ignores a distant pointer, then is pulled toward it once it comes close.',
    {
      'tf:x': { modulators: [mod('magnetX', 0.2, follow(0.55, 0.35))] },
      'tf:y': { modulators: [mod('magnetY', 0.2, follow(0.55, 0.35))] },
      'tf:scale': { modulators: [mod('proximity', 0.03, follow(0.6))] },
    },
    { scale: 0.62 },
  ),
  behaviour('hover-distortion', 'A small lens bulges the picture under the pointer and ripples it when the pointer moves fast.', { 'tf:warp': { modulators: [mod('pointerSpeed', 0.5, follow(0.65))] } }, { push: 0.45, reach: 0.14 }),
  behaviour('click-triggered-effects', 'Each click sends rings rippling out through the picture from where you clicked.', { 'tf:scale': { modulators: [mod('click', 0.01, follow(0.4, 0.5))] } }, { ripple: 1, scale: 1.05 }),
  behaviour(
    'drag-based-manipulation',
    'Drag on the canvas to move the card directly; it tips slightly in the direction it is dragged.',
    {
      'tf:x': { modulators: [mod('dragX', 0.5)] },
      'tf:y': { modulators: [mod('dragY', 0.5)] },
      'tf:tiltX': { modulators: [mod('dragX', 0.15, follow(0.7))] },
      'tf:tiltY': { modulators: [mod('dragY', -0.15, follow(0.7))] },
    },
    { scale: 0.65 },
  ),
  behaviour('real-time-color-changing', 'Colours cycle round the colour wheel over the loop and shift further as the pointer moves.', {
    'tf:hue': { modulators: [mod('lfo', 0.5, { shape: 'saw', cycles: 1 }), mod('pointerX', 0.2, follow(0.5))] },
  }),
  behaviour(
    'audio-reactive-visuals',
    'The picture pumps with the bass, warps with the loudness and shifts colour with the highs. Uses your music or microphone, or a simulated beat.',
    {
      'tf:scale': { modulators: [mod('audio', 0.03, { band: 'bass' })] },
      'tf:warp': { modulators: [mod('audio', 0.5, { band: 'level', ...follow(0.3) })] },
      'tf:hue': { modulators: [mod('audio', 0.06, { band: 'treble' })] },
    },
    { scale: 1.05 },
  ),
  behaviour(
    'time-based-animation',
    'A keyframed journey: the card glides, turns and grows on a timeline, and returns to its start at the loop point.',
    {
      'tf:x': {
        keyframes: [
          { t: 0, value: -0.15, ease: 'inOut' },
          { t: 3, value: 0.15, ease: 'back' },
          { t: 6.5, value: 0, ease: 'out' },
          { t: 10, value: -0.15, ease: 'linear' },
        ],
      },
      'tf:rotate': {
        keyframes: [
          { t: 0, value: -8, ease: 'inOut' },
          { t: 5, value: 12, ease: 'inOut' },
          { t: 10, value: -8, ease: 'linear' },
        ],
      },
      'tf:scale': {
        keyframes: [
          { t: 0, value: 0.6, ease: 'inOut' },
          { t: 6.5, value: 0.8, ease: 'inOut' },
          { t: 10, value: 0.6, ease: 'linear' },
        ],
      },
    },
  ),
  behaviour(
    'randomized-motion',
    'The picture drifts, sways and turns in a smooth random way that still loops seamlessly.',
    {
      'tf:x': { modulators: [mod('random', 0.04, { cycles: 2 })] },
      'tf:y': { modulators: [mod('random', 0.04, { cycles: 2 })] },
      'tf:rotate': { modulators: [mod('random', 0.02, { cycles: 1 })] },
    },
    { scale: 1.18 },
  ),
  behaviour(
    'interactive-distortion',
    'Moving the pointer quickly churns the picture; it calms down again when the pointer rests.',
    {
      'tf:warp': { modulators: [mod('pointerSpeed', 1, follow(0.72))] },
      'tf:push': { modulators: [mod('pointerSpeed', 0.35, follow(0.6))] },
    },
    { reach: 0.35, scale: 1.06 },
  ),
  behaviour(
    '3d-camera-movement',
    'The picture turns in 3D toward the pointer, like a card held in your hand.',
    {
      'tf:tiltX': { modulators: [mod('pointerX', 0.3, follow(0.7))] },
      'tf:tiltY': { modulators: [mod('pointerY', -0.3, follow(0.7))] },
    },
    { scale: 0.74 },
  ),
  behaviour(
    'scroll-driven-morphing',
    'Scrolling melts the picture and turns its colours; scrolling back restores it.',
    {
      'tf:warp': { modulators: [mod('scroll', 0.85, follow(0.5))] },
      'tf:hue': { modulators: [mod('scroll', 0.25, follow(0.5))] },
      'tf:scale': { modulators: [mod('scroll', 0.04, follow(0.5))] },
    },
    { scale: 1.06 },
  ),
  {
    id: 'motion/fluid-cursor-effects',
    fidelity: 'native',
    role: 'behaviour',
    animated: true,
    description: 'Adds a liquid layer on top: moving the pointer stirs it, bending the picture and leaving a coloured trail.',
    layers: [{ generator: 'motion.fluidCursor', name: 'Fluid cursor' }],
    behaviour: { motion: {} },
  },
  {
    id: 'motion/particle-interaction',
    fidelity: 'native',
    role: 'behaviour',
    animated: true,
    description: 'Adds glowing sparks around the pointer that scatter away from it as it moves.',
    layers: [{ generator: 'motion.sparks', name: 'Pointer sparks', blend: 'screen' }],
    behaviour: { motion: {} },
  },
  behaviour(
    'procedural-animation',
    'Several gentle motions layered together, all generated by rules, that loop seamlessly.',
    {
      'tf:rotate': { modulators: [mod('lfo', 0.02, { cycles: 1 })] },
      'tf:scale': { modulators: [mod('lfo', 0.012, { cycles: 2, offset: 0.25 })] },
      'tf:warp': { modulators: [mod('lfo', 0.35, { shape: 'triangle', cycles: 2, offset: 0.25 })] },
      'tf:hue': { modulators: [mod('random', 0.08, { cycles: 1 })] },
      'tf:x': { modulators: [mod('random', 0.012, { cycles: 3 })] },
    },
    { scale: 1.22 },
  ),
];

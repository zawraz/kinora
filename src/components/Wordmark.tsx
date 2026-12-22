/**
 * Kinora's name as a logo: lowercase "kinora" in Lexend ExtraBold on a white slab with a yellow strip on
 * its left, casting the same hard shadow as the cards.
 *
 * Drawn in units of the font size (100). The clear space is measured from the letters themselves: 24
 * round them and 24 after the strip. At the default scale of 0.3 the outline is 3 px and the shadow 6 px,
 * like a card's. The name it shows is decoration; the caller gives the accessible name.
 */
const INK = 'var(--color-ink)'

/** The ink of "kinora" in Lexend 800 at size 100: its left and right edges and how far it rises above the baseline. */
const LETTERS = { left: 6, right: 336.1, ascent: 82, descent: 1 }
const PAD = 24
const STRIP = 30
const EDGE = 10
const SHADOW = 20

const WIDTH = EDGE + STRIP + PAD + (LETTERS.right - LETTERS.left) + PAD
const HEIGHT = EDGE + PAD + LETTERS.ascent + LETTERS.descent + PAD
const VIEW = { x: -EDGE / 2, y: -EDGE / 2, width: WIDTH + SHADOW + EDGE / 2, height: HEIGHT + SHADOW + EDGE / 2 }

export function Wordmark({ scale = 0.3 }: { scale?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      width={VIEW.width * scale}
      height={VIEW.height * scale}
      className="block overflow-visible"
    >
      <rect x={SHADOW} y={SHADOW} width={WIDTH} height={HEIGHT} fill={INK} />
      <rect width={WIDTH} height={HEIGHT} fill="#ffffff" stroke={INK} strokeWidth={EDGE} />
      <rect width={STRIP} height={HEIGHT} fill="var(--color-signal)" stroke={INK} strokeWidth={EDGE} />
      <text
        x={EDGE / 2 + STRIP + PAD - LETTERS.left}
        y={EDGE / 2 + PAD + LETTERS.ascent}
        fill={INK}
        fontFamily="Lexend, Arial, sans-serif"
        fontWeight={800}
        fontSize={100}
      >
        kinora
      </text>
    </svg>
  )
}

import type { BodyPart } from '../../convex/model/bodyParts'

/** Half of a figure, seen from the front and from the back; the other half is its mirror image. */
const HALVES: Record<'front' | 'back', { part: BodyPart | null; shape: string }[]> = {
  front: [
    { part: 'neck', shape: 'M101 55 L109 52 L110 64 L101 67Z' },
    { part: 'traps', shape: 'M101 69 L112 66 L132 77 L101 81Z' },
    { part: 'shoulders', shape: 'M134 78 Q158 80 160 108 Q150 112 142 104 Q138 90 126 82Z' },
    { part: 'chest', shape: 'M102 84 L126 85 Q138 94 140 110 Q134 126 116 126 Q104 124 102 118Z' },
    { part: 'biceps', shape: 'M144 110 Q154 116 160 112 Q166 134 162 152 Q154 158 148 150 Q142 130 144 110Z' },
    { part: 'forearms', shape: 'M150 158 Q158 162 163 156 Q172 180 172 206 L162 208 Q152 184 150 158Z' },
    { part: 'abs', shape: 'M102 130 L120 130 L120 186 Q112 200 102 204Z' },
    { part: 'abs', shape: 'M123 130 Q134 128 138 118 L134 160 Q134 176 137 188 L123 186Z' },
    { part: 'abductors', shape: 'M124 191 L139 193 L145 214 L127 216Z' },
    { part: 'quads', shape: 'M121 222 L145 218 Q151 252 141 296 Q132 304 124 298 Q117 262 121 222Z' },
    { part: 'adductors', shape: 'M102 214 L118 220 Q115 254 119 284 Q106 258 102 214Z' },
    { part: null, shape: 'M122 318 L141 318 Q144 344 134 384 L125 384 Q118 346 122 318Z' },
  ],
  back: [
    { part: 'neck', shape: 'M101 55 L109 52 L110 63 L101 66Z' },
    { part: 'traps', shape: 'M101 68 L112 65 L132 78 L113 100 L104 126 L101 126Z' },
    { part: 'shoulders', shape: 'M134 78 Q158 80 160 108 Q150 112 142 104 Q138 90 126 82Z' },
    { part: 'middleBack', shape: 'M116 103 L134 84 Q140 95 141 109 L110 121Z' },
    { part: 'lats', shape: 'M109 124 L141 112 Q138 144 122 162 L104 148 L104 132Z' },
    { part: 'triceps', shape: 'M144 110 Q154 116 160 112 Q166 134 162 152 Q154 158 148 150 Q142 130 144 110Z' },
    { part: 'forearms', shape: 'M150 158 Q158 162 163 156 Q172 180 172 206 L162 208 Q152 184 150 158Z' },
    { part: 'lowerBack', shape: 'M102 153 L120 167 L122 192 L102 198Z' },
    { part: null, shape: 'M125 164 L136 146 L137 188 L125 190Z' },
    { part: 'glutes', shape: 'M102 202 L139 194 Q148 214 142 234 Q124 244 102 232Z' },
    { part: 'hamstrings', shape: 'M104 238 Q122 248 143 238 Q148 268 139 298 L122 298 Q108 268 104 238Z' },
    { part: 'calves', shape: 'M120 306 L141 306 Q148 330 137 356 L133 384 L126 384 Q116 336 120 306Z' },
  ],
}

/** From untouched to 7 sets and more; the first is white, so every part has an outline. */
export const LEVELS = ['fill-white', 'fill-map-1', 'fill-map-2', 'fill-map-3'] as const

/** How strong a colour a number of sets gets. */
export const levelOf = (sets: number): (typeof LEVELS)[number] => LEVELS[sets < 1 ? 0 : sets < 4 ? 1 : sets < 7 ? 2 : 3]

/**
 * The body from the front and from the back, each part in the colour `fillOf` gives it. With
 * `onToggle` a tap picks a part; that is a shortcut, so the same choice must also be on offer as
 * buttons.
 */
export function BodyMap({
  label,
  fillOf,
  onToggle,
  className = '',
}: {
  label?: string
  fillOf: (part: BodyPart) => string
  onToggle?: (part: BodyPart) => void
  /** Sets the height. */
  className?: string
}) {
  return (
    <div role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="flex gap-4">
      {(['front', 'back'] as const).map((side) => (
        <svg key={side} viewBox="22 4 156 402" className={`w-auto fill-map-none ${className}`}>
          <ellipse cx="100" cy="30" rx="19" ry="24" />
          <rect x="91" y="50" width="18" height="16" />
          {[undefined, 'matrix(-1 0 0 1 200 0)'].map((mirror) => (
            <g key={mirror ?? 'half'} transform={mirror}>
              {HALVES[side].map(({ part, shape }) =>
                part ? (
                  <path
                    key={shape}
                    d={shape}
                    strokeWidth="1.2"
                    className={`stroke-map-line ${fillOf(part)} ${onToggle ? 'cursor-pointer' : ''}`}
                    onClick={onToggle && (() => onToggle(part))}
                  />
                ) : (
                  <path key={shape} d={shape} />
                ),
              )}
              <ellipse cx="168" cy="219" rx="7" ry="10" />
              <ellipse cx="131" cy={side === 'back' ? 301 : 308} rx="8" ry={side === 'back' ? 3 : 8} />
              <path d="M124 388 L136 388 L144 402 L122 402Z" />
            </g>
          ))}
        </svg>
      ))}
    </div>
  )
}

/** How many sets each colour stands for, as `levelOf` picks them. */
const RANGES = ['0', '1–3', '4–6', '7+']

/** What the colours of the body map mean. The map's own label says it in words. */
export function BodyMapLegend({ title }: { title: string }) {
  return (
    <div aria-hidden className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-semibold">
      <span>{title}</span>
      {LEVELS.map((level, index) => (
        <span key={level} className="flex items-center gap-1">
          <svg viewBox="0 0 26 14" className={`h-3.5 ${level} stroke-map-line`}>
            <rect x="0.5" y="0.5" width="25" height="13" />
          </svg>
          {RANGES[index]}
        </span>
      ))}
    </div>
  )
}

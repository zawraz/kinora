import type { Modifier } from '@dnd-kit/core'

/**
 * Keeps a held item from drifting sideways where the list is one column. In a grid it has to move
 * sideways too, or it could never change places with the one next to it.
 */
export const upAndDownInOneColumn: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
  const isGrid = !!draggingNodeRect && !!containerNodeRect && containerNodeRect.width >= 2 * draggingNodeRect.width
  return isGrid ? transform : { ...transform, x: 0 }
}

/** Keeps a held item in its row. */
export const sidewaysOnly: Modifier = ({ transform }) => ({ ...transform, y: 0 })

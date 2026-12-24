import { MAX_CARD_REMARKS, MAX_REMARKS_COUNTED } from '../../convex/model/comments'

/** A number of remarks as it is shown. They are counted only so far; past that it has a plus. */
export const remarkCount = (count: number, left = count) => (count >= MAX_REMARKS_COUNTED ? `${left}+` : String(left))

/** The same on a client's card, which counts less far. */
export const cardRemarkCount = (count: number) => (count >= MAX_CARD_REMARKS ? `${count}+` : String(count))

import type { Doc } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import { ensureProgram } from './programs'
import { ENDURANCE, UNSAVED } from './trainings'
import { isSame, plannedTraining, planOrder, planTraining, touch } from './unsaved'
import { requireCoach } from './users'

/** Notes that the coach has changed something of a training, when a client follows its plan. */
export async function touchPlanOf(ctx: MutationCtx, { clientId }: Pick<Doc<'trainings'>, 'clientId'>): Promise<void> {
  if (!clientId) return
  const { _id: programId } = await ensureProgram(ctx, clientId)
  await touch(ctx, programId, (await requireCoach(ctx))._id)
}

/** Changes a training's name or endurance: at once in a plan being prepared, and in one a client follows once it is saved. */
export async function changeTraining(
  ctx: MutationCtx,
  training: Doc<'trainings'>,
  change: { name?: string; parts?: Doc<'trainings'>['parts'] | null },
): Promise<void> {
  const { _id, clientId, endedAt } = training
  const { name, parts } = change
  // Endurance that is added comes last, wherever there was some before.
  const { parts: partsBefore, exerciseOrder = [] } = plannedTraining(training)
  const orderWithout = parts && !partsBefore && exerciseOrder.includes(ENDURANCE) ? exerciseOrder.filter((each) => each !== ENDURANCE) : undefined
  if (clientId === undefined || endedAt === UNSAVED) {
    await ctx.db.patch('trainings', _id, {
      ...(name !== undefined && { name }),
      ...(parts !== undefined && { parts: parts ?? undefined }),
      ...(orderWithout && { exerciseOrder: orderWithout }),
    })
  } else {
    await planTraining(ctx, _id, {
      ...(name !== undefined && { name: name === training.name ? undefined : name }),
      ...(parts !== undefined && { parts: isSame(parts ?? undefined, training.parts) ? undefined : parts }),
    })
    if (orderWithout) await planOrder(ctx, training, orderWithout)
  }
  await touchPlanOf(ctx, training)
}

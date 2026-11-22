import { Activity } from '../models/Activity.js';

/**
 * Appends an entry to the activity log. Call inside the same transaction as
 * the change it describes so the timeline can never disagree with the data.
 */
export async function logActivity(
  { entityType, entityId, entityRef, action, message, meta, user },
  session,
) {
  await Activity.create(
    [
      {
        entityType,
        entityId,
        entityRef,
        action,
        message,
        meta,
        user: user?._id,
        userName: user?.name,
      },
    ],
    { session },
  );
}

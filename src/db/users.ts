import { db } from './index.ts';
import { users, auditLogs } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function recordAuditLog(
  userUid: string,
  action: string,
  details: string,
  projectId?: number
) {
  try {
    await db.insert(auditLogs).values({
      userUid,
      projectId: projectId ?? null,
      action,
      details: details.slice(0, 1000),
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}

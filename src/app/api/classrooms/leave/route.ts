import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, getAdminAuth } from '@/lib/firebase/server';

export async function POST(req: NextRequest) {
  try {
    const db = getAdminDb();
    const auth = getAdminAuth();

    const body = await req.json();
    const { classroomId, token } = body;

    if (!classroomId || !token) {
      return NextResponse.json({ error: 'Missing classroom ID or auth token.' }, { status: 400 });
    }

    // Verify user's token
    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const classroomRef = db.collection('classrooms').doc(classroomId);
    const userClassroomRef = db.collection('users').doc(userId).collection('classrooms').doc(classroomId);

    await db.runTransaction(async (transaction) => {
      const classroomDoc = await transaction.get(classroomRef);
      if (!classroomDoc.exists) {
        throw new Error('Classroom not found.');
      }

      const classroomData = classroomDoc.data();
      if (classroomData?.creatorId === userId) {
        throw new Error("The creator cannot leave the classroom. Delete it instead.");
      }

      // Remove user from the classroom's memberIds and delete user's own classroom reference
      transaction.update(classroomRef, {
        memberIds: FieldValue.arrayRemove(userId)
      });
      transaction.delete(userClassroomRef);
    });

    return NextResponse.json({ message: 'Successfully left classroom.' }, { status: 200 });

  } catch (error: any) {
    console.error('Error leaving classroom:', error);
    if (error.code === 'auth/id-token-expired') {
      return NextResponse.json({ error: 'Authentication token has expired. Please sign in again.' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message || 'An unexpected error occurred.' }, { status: 500 });
  }
}

export interface SelfIntroduction {
  id?: string;
  userId: string;
  company: string;
  jobRole: string;
  question: string;
  content: string;
  aiAnalysis: string;
  createdAt: any; // Using any for simplicity with Firestore Timestamp/FieldValue
  updatedAt: any;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
export type ViewMode = 'list' | 'editor';

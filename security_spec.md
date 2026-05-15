# Security Specification - 취업코칭 (Job Coaching)

## 1. Data Invariants
- A `SelfIntroduction` must belong to a valid `userId`.
- Users can only read, create, update, and delete their own essays.
- Fields like `userId` and `createdAt` are immutable after creation.
- `aiAnalysis` is typically set based on AI feedback, but for this app's simplicity (client-side only), the user writes it back to Firestore.

## 2. The "Dirty Dozen" Payloads (Deny cases)
1. **Identity Spoofing**: Creating an essay with `userId` of another user.
2. **Identity Takeover**: Updating an existing essay's `userId` to one's own.
3. **Malicious Content**: Injecting extremely large strings (>100KB) into `content`.
4. **Invalid ID**: Using non-alphanumeric characters in Document IDs.
5. **Timestamp Fraud**: Setting `createdAt` to a future date instead of `request.time`.
6. **Orphaned Writes**: Reading someone else's essays by guessing IDs.
7. **Bypassing Verification**: Writing without a verified email (if strict mode is on).
8. **Shadow Field**: Adding `isAdmin: true` to the document.
9. **Type Mismatch**: Sending a number for the `content` field.
10. **State Corruption**: Deleting someone else's essay.
11. **Mass Read**: Attempting to list all essays without a `userId` filter.
12. **Blanket Update**: Changing `createdAt` after it's set.

## 3. Test Runner (Conceptual)
All payloads above must return `PERMISSION_DENIED`.

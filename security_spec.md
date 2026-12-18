# Security Specification — JobsNath.com (Vardhman Consultancy Services)

## 1. Data Invariants
1. **Candidate PII & NMC Verification**: Only the owning candidate (`candidateId == request.auth.uid`) or a verified admin can read `/candidates/{candidateId}`. A candidate cannot set `nmcVerificationStatus` to `'verified'` on create or update; only an admin can verify NMC registration.
2. **Mandatory Resume Gate**: A candidate cannot submit a `/applications/{applicationId}` document unless their `/candidates/{request.auth.uid}` profile exists, has `hasResume == true`, and `resumeSummaryText.size() >= 30`.
3. **Employer & Job Integrity**: A job in `/jobs/{jobId}` can only be created by a registered employer (`exists(/databases/$(database)/documents/employers/$(request.auth.uid))`) or admin, with `employerId == request.auth.uid`.
4. **Application Relational Integrity & Terminal Locking**: An application's `employerId` must match the target job's `employerId` and the target job must be `'active'`. Only the owning employer or admin can update `status`, and once `status` reaches `'offered'` or `'rejected'`, non-admins cannot mutate it.
5. **Strict Timestamps & Immutable Owners**: All `createdAt` and `updatedAt` fields must equal `request.time`; `uid`, `employerId`, `candidateId`, and `createdAt` are immutable after creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Verify NMC Spoof**: Candidate creates `/candidates/{uid}` with `nmcVerificationStatus: "verified"` -> `PERMISSION_DENIED`.
2. **Apply Without Resume**: Candidate with `hasResume: false` attempts to create `/applications/{appId}` -> `PERMISSION_DENIED`.
3. **Blanket Candidate List Scrape**: Authenticated user tries to list `/candidates` -> `PERMISSION_DENIED`.
4. **PII Cross-Read**: User A reads `/candidates/UserB` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Job**: Employer creates `/jobs/{jobId}` with extra field `isFeatured: true` -> `PERMISSION_DENIED`.
6. **Spoofed Employer Job Post**: User without `/employers/{uid}` tries to create `/jobs/{jobId}` -> `PERMISSION_DENIED`.
7. **Application Status Forgery**: Candidate tries to update `/applications/{appId}` `status` to `"offered"` -> `PERMISSION_DENIED`.
8. **Terminal State Re-open**: Employer tries to update an `"offered"` application back to `"submitted"` -> `PERMISSION_DENIED`.
9. **Wrong Employer Application Read**: Employer B tries to list `/applications` belonging to Employer A -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Creating `/jobs/<1000-char-invalid-id>` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating `/jobs/{jobId}` with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Unverified Admin Email Spoof**: User with `email: "cvforvcs@gmail.com"` and `email_verified: false` tries admin update -> `PERMISSION_DENIED`.

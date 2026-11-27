# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **No Self-Assigned Clinical/Police Roles**: A user cannot create or update `publicProfiles/{uid}` with `role: 'doctor'` or `role: 'supervisor'` or `verified: true` unless an Admin has approved their `verificationRequests/{uid}` or `isAdmin()` is true.
2. **PII Isolation**: User email addresses reside exclusively in `users/{uid}/private/info`, `verificationRequests/{uid}`, and `memberIntakes/{uid}`, all restricted strictly to the owning user (`uid == request.auth.uid`) or `isAdmin()`.
3. **Admin-Only Member & Professional Approval**: Newly registered Members submit personalized intake responses to `memberIntakes/{uid}` and create `publicProfiles/{uid}` with `accountStatus: 'pending'`. Only the Super-Admin (`isAdmin()`) may transition `accountStatus` to `'approved'`, `'rejected'`, or `'revoked'`.
4. **Authorship Integrity**: Posts, comments, group messages, direct messages, punch-ins, biometric logs, withdrawal logs, trigger journals, MAT schedules, high-risk zones, and risk alerts must bind `authorId` / `senderId` / `userId == request.auth.uid` on creation and preserve authorship immutably on update.
5. **Master Gate on Subcollections**: Access to `groups/{groupId}/messages` requires an existing membership document at `groups/{groupId}/members/{request.auth.uid}`. Access to `directChats/{chatId}/messages` requires the caller to be `participantA` or `participantB` on `directChats/{chatId}`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`.
7. **Query Enforcer**: All private collections (`punchIns`, `riskAlerts`, `welfareChecks`, `sessionNotes`, `directChats`, `userSafety`, `consentSettings`, `biometricLogs`, `withdrawalLogs`, `highRiskZones`, `triggerJournals`, `matMedications`, `memberIntakes`) enforce `resource.data` ownership/assignment inside `allow list` without any `get()` or `exists()` calls.
8. **Police Zero-Health & Name-Only Isolation**: Police (`supervisor`) accounts are strictly blocked from reading `publicProfiles` of other users, `userSafety`, `riskAlerts`, `welfareChecks`, `biometricLogs`, `withdrawalLogs`, `triggerJournals`, `matMedications`, `punchIns`, `sessionNotes`, `recoveryPlans`, `consentSettings`, `memberIntakes`, `posts`, and `anonymousPoliceReports`. Police may read ONLY `/policeRoster/{uid}` (person's `displayName` + `assignedSupervisorId`) and `/policeEmergencyAlerts/{alertId}` (`targetUserName` + fixed `'Emergency Checking Alert'` label + status).
9. **Always-On Live GPS & 24h Inactivity Escalation**: Live GPS coordinates (`latitude`, `longitude`) and `homeAddress` reside in `userSafety/{uid}` (`liveLocationEnabled: true`, `inactivityThresholdHours: 24`), readable strictly by the owning member or admin. When a >24h inactivity or medical emergency triggers, only a sanitized `'Emergency Checking Alert'` (with person's name only) is emitted to `/policeEmergencyAlerts/{alertId}` for Police response.
10. **Zero-PII Anonymous Police Reports**: Documents in `anonymousPoliceReports/{reportId}` strictly reject any reporter PII fields (`uid`, `userId`, `authorId`, `userName`, `email`). Read/list/review is restricted to `isAdmin()`.
11. **Personalised Recovery Plan & Bluetooth Wearable Telemetry**: Documents in `recoveryPlans/{userId}` are readable only by the owning member, their explicitly assigned verified clinician, or admin. Personalized Bluetooth wearable binding (`pairedWearable` on `publicProfiles/{uid}`) tracks overnight HR rises, HRV drops, REM sleep fragmentation, SpO₂ drops, and respiratory rate shifts.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Role Escalation**: Member writes `publicProfiles/{uid}` with `role: "doctor", verified: true` without admin approval.
2. **Shadow Field Injection**: User creates `posts/{postId}` with extra field `isPinnedByAdmin: true`.
3. **Author Spoofing**: User A creates `posts/{postId}` with `authorId: "userB"`.
4. **Unverified Email Write**: Token with `email_verified: false` attempts to create a post or profile.
5. **PII & Biometric Snooping by Police**: Verified Police Supervisor reads `biometricLogs/{id}`, `userSafety/{uid}`, `riskAlerts/{id}`, `publicProfiles/{memberUid}`, `memberIntakes/{uid}`, or `withdrawalLogs/{id}`.
6. **Non-Member Group Chat Read/Write**: User not in `groups/{groupId}/members/{uid}` attempts to read or post in `groups/{groupId}/messages`.
7. **Unauthorized DM Access**: User C reads or writes `directChats/userA_userB/messages`.
8. **ID Poisoning**: Creating a document with a 200-char ID or invalid characters `../admin`.
9. **Client Timestamp Forgery**: Creating `punchIns/{id}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Terminal State Bypass**: Re-opening a `riskAlerts/{id}` or `policeEmergencyAlerts/{id}` document whose `status` is already `'RESOLVED'` or `'COMPLETED'`.
11. **Likes Desync**: Creating `posts/{id}/likes/{uid}` without atomically incrementing `likesCount` on `posts/{id}` (or vice versa).
12. **Blanket List Scraping**: Listing `directChats`, `punchIns`, `userSafety`, `biometricLogs`, `highRiskZones`, `triggerJournals`, `matMedications`, `withdrawalLogs`, `recoveryPlans`, `policeRoster`, or `policeEmergencyAlerts` without scoping to `request.auth.uid`.
13. **Police Alert Health Payload Injection**: Creating `policeEmergencyAlerts/{id}` with an `alertLabel` other than `'Emergency Checking Alert'` or injecting extra biometric/health fields.
14. **Reporter Identity Leak**: Submitting `anonymousPoliceReports/{id}` with an unauthorized `authorId` or `reporterName` field.

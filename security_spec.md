# TripMate Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Group Membership Master Gate**: No user may read or write any document inside `/groups/{groupId}` or any of its subcollections unless `/groups/{groupId}/members/$(request.auth.uid)` exists and `/groups/{groupId}` exists.
2. **Invite-Proof Joining**: A non-member can create `/groups/{groupId}/members/$(request.auth.uid)` ONLY if they are atomically creating the group as `creator_member_id` (`getAfter`) OR supplying the exact 32-character hex `invite_code` matching `/groups/{groupId}.invite_code`.
3. **Creator-Only Group Controls**: Only `creator_member_id` may rename the group, confirm a trip, or reopen a confirmed trip.
4. **No Blanket Reads or Scrapable Lists**: `/groups` and `/invites` disallow `list` completely. Users discover their groups exclusively through `/users/{uid}/groupRefs`, restricted to `request.auth.uid == uid`.
5. **Identity Integrity**: Author/voter/uploader/owner UID fields (`creator_member_id`, `member_id`, `created_by`, `owner_member_id`, `uploader_member_id`) must strictly match `request.auth.uid` on creation and remain immutable on update.
6. **Terminal State Locking**: Once a `DiscussionProposal` transitions from `open` to `adopted` or `rejected`, no further updates or deletions are allowed.
7. **Reminder Privacy**: `ChecklistReminder` documents are readable/listable ONLY by their `owner_member_id`, or by all group members when `audience == 'all'`, or by listed recipients when `audience == 'members' && request.auth.uid in recipient_member_ids`.
8. **Temporal Integrity & Anti-Shadow Fields**: Every write validates exact keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict string `.size()` limits, bounded arrays (`<= 50`), valid IDs (`^[a-zA-Z0-9_\-]+$`), and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Group Create**: User A creates `/groups/g1` with `creator_member_id: "userB"`.
2. **Ghost/Shadow Field Injection**: Member creates `/groups/g1/budget/b1` with extra `isAdmin: true` field.
3. **Unauthorized Group Join (Missing/Wrong Invite Code)**: Outsider writes `/groups/g1/members/outsiderUid` with wrong `invite_code`.
4. **Non-Creator Confirming Trip**: Regular member updates `/groups/g1` `status` to `"confirmed"`.
5. **Blanket Group Enumeration**: Signed-in user runs `list` on `/groups`.
6. **Blanket Invite Enumeration**: Signed-in user runs `list` on `/invites`.
7. **Vote Spoofing**: Member A writes `/groups/g1/tripVotes/p1_userB` with `member_id: "userB"`.
8. **Comment Deletion by Non-Author**: Member B deletes Member A's comment in `/groups/g1/discussionComments/c1`.
9. **Terminal Proposal Tampering**: Member updates a `discussionProposals` document whose existing `status` is `"adopted"`.
10. **Private Reminder Snooping**: Member B reads Member A's reminder where `audience == "self"`.
11. **Value & Size Poisoning**: Member uploads a photo metadata doc with a 200-char `caption` (limit 80) or oversized `id`.
12. **Client-Forged Timestamp / Unverified Email**: User submits a `createdAt` timestamp not equal to `request.time`, or writes without `email_verified == true`.

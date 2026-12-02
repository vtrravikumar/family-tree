# Vansvriksh Friends & Family Beta — Participant Notes

**Status: Owner-approved staged beta plan and participant privacy/lifecycle wording. Control 17's first production scheduled cleanup execution is now verified.**  
**Audience:** Close family, siblings and selected relatives, invited gradually by the owner. Initial role: Viewer for every participant.

## What this beta is for

Vansvriksh is an early-access family-history application. This bounded beta is intended to validate everyday family workflows with a small group: creating or selecting a family, maintaining people and relationships, viewing family information, and collaborating through assigned family roles.

This is a limited UAT release, not a declaration that the product is complete or formally certified.

## What participants can do

For the initial staged cohort, participants will be assigned the **Viewer** role. They can view family information and the family tree. Editing, importing/exporting and membership administration are not part of the initial Viewer access. Any later role changes will be made deliberately by the owner after reviewing beta feedback.

For future role assignments, the application supports role-dependent capabilities such as:
- View family information and the family tree.
- Add or update people and relationships where their role permits.
- Invite family members and manage membership where their role permits.
- Export or import supported family workbook data where their role permits.

Anyone with a verified Google account may register for Vansvriksh. A Google sign-in alone does not grant access to any family. Access to Komal Family, Raman Family or another family requires a valid invitation to that specific family, followed by acceptance using the invited Google email. The role assigned in that family controls the available actions.

## Important limitations and data-safety guidance

- Treat this as an early-access service. Features and workflows may change during the beta.
- Do not use Vansvriksh as the only copy of important family records. Keep your own appropriate copy of information you cannot afford to lose.
- Do not enter passwords, financial details, government identity numbers, medical records or other highly sensitive information that is not needed for family history.
- Obtain appropriate consent before adding personal details about living relatives.
- Family information is shared with members who are authorized for that family. The service is not an end-to-end encrypted private vault.
- Invitations are intended only for the invited email identity. Do not forward invitation links.
- Use the least-privileged role that supports the participant's needs.
- Sessions have a seven-day absolute expiry. Sign out when finished, especially on a shared device.
- Family Owners/Admins can remove members; removal ends access to that family on subsequent requests.
- There is no self-service account-deletion flow during this beta. Account-deletion requests are reviewed manually by the owner. Do not assume that deleting a family and deleting a Google account are the same operation.
- Production D1 backups are encrypted and stored privately with defined retention, and a recovery rehearsal has been completed. Keep your own appropriate copy of important family records; backup restoration is an owner-operated recovery procedure, not a self-service feature.

## Support and reporting problems

Contact the beta owner through WhatsApp using the contact details already shared with you. If WhatsApp is unavailable or you prefer email, write to **vtr.ravikumar@gmail.com**.

Please report suspected unauthorized access, exposed information, unexpected changes or data loss promptly. Include the approximate time and timezone, the affected family/workflow, what you tried and what happened. A screenshot can help, but remove unrelated personal information first.

Never send passwords, Google verification codes, session cookies, invitation links or API credentials in a support report.

For account-deletion requests, or help with family deletion, email **vtr.ravikumar@gmail.com**. The owner will verify the requester and review family ownership and continuity before taking any action. Do not expect immediate deletion or assume shared family data will be deleted by default.

## What we ask from beta participants

- Use the application for normal family-history tasks, within the role assigned to you.
- Tell us when something is confusing, incorrect, inaccessible or unexpectedly editable.
- Report suspected cross-family visibility or permission problems immediately and stop using the affected workflow until the owner responds.
- Do not deliberately test destructive actions or attempt to access another family's information.
- Share feedback through the support route above. Please avoid sending family records or sensitive personal details unless specifically necessary and agreed.

## Owner release checklist — not participant instructions

Before invitations are sent, the owner must:
- [x] Owner approved this participant note as the staged beta plan on 2026-11-25; the approved privacy/lifecycle wording is documented and Control 17 is closed.
- [x] Confirmed initial cohort: close family, siblings and selected relatives; all initially Viewer-only.
- [x] Support route approved: WhatsApp with the owner; email fallback vtr.ravikumar@gmail.com.
- [x] Owner approved participant-facing privacy/lifecycle wording on 2026-11-26.
- [x] Verified the first production scheduled cleanup execution on 2026-11-30 at 07:47:41 IST; the Cloudflare invocation export records outcome `ok`.
- [x] Conditional GO approved for a manually managed, gradual invitation sequence after Control 17 closes. The owner will send invitations personally; no automated or bulk invitation campaign.

**Current release state:** Control 17 is closed based on the observed production scheduled execution and approved participant wording. The owner may begin a manually managed, gradual invitation sequence for the selected family cohorts. No automated invitations or bulk rollout are authorized.


## Privacy and lifecycle disclosure — owner approved 2026-11-26

The owner approved the following participant-facing disclosures for the bounded Friends & Family beta, with the retention and backup details clarified on 2026-12-02:

- Google sign-in by itself does not grant access to any family; access requires membership in that family.
- Family information is shared with members authorized for that family. Vansvriksh is not an end-to-end encrypted private vault.
- Participants should not enter passwords, financial details, government identity numbers, medical records or other highly sensitive information that is not needed for family history.
- Participants should obtain appropriate consent before adding personal details about living relatives.
- Sessions have a seven-day absolute expiry. Participants should sign out when finished, especially on shared devices.
- Invitations are intended for the invited email identity, expire after seven days and should not be forwarded.
- Family Owners/Admins can remove members; removal ends access to that family on subsequent requests.
- Account deletion is not self-service during this beta. Requests are manually reviewed by the owner at vtr.ravikumar@gmail.com; no immediate-deletion guarantee is made.
- Expired session and invitation records are retained for operational purposes, but cannot be used after expiry or revocation. Family and platform audit records are retained for 90 days.
- Production D1 backups are encrypted and stored privately. Weekly backups are retained for 56 days; monthly and pre-migration backups are retained for 365 days. Recovery is owner-operated, not self-service.
- Important family records should not be kept only in Vansvriksh. Participants should retain their own appropriate copies.

The owner confirmed on 2026-11-30 that registration may remain open to any verified Google account. Family participation remains invitation-controlled per family; registration does not grant family access. The first production scheduled cleanup execution was observed on 2026-11-30 at 07:47:41 IST and completed with outcome `ok`. The owner confirmed on 2026-12-02 that both family and platform audit records have 90-day retention, while expired session and invitation rows are retained but unusable. Control 17 is closed; the owner-approved staged invitation plan may proceed manually and gradually.

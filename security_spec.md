# Security Specification — Fechamento Padronharia

## 1. Data Invariants

1. **Zero Unauthenticated Access**: No collection permits unauthenticated read or write operations. Every standard write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Strict Ownership & Admin Isolation**: Every business record (`clients`, `products`, `clientPrices`, `transactions`, `monthlyClosings`, `closingAdjustments`, `auditLogs`, `settings`) is bound to `ownerId == request.auth.uid` (or bootstrapped verified admin email `jacksonkennedyedit@gmail.com`). No blanket `isSignedIn()` reads or client-delegated list queries exist.
3. **Referential Integrity**: `clientPrices` and `transactions` require existing parent `clients/{clientId}` and `products/{productId}` owned by the same owner. `monthlyClosings` and `closingAdjustments` require an existing `clients/{clientId}` owned by the same owner.
4. **Financial Precision & Mathematical Integrity**: All monetary values are stored as integer cents (`unitPriceCents >= 0`, `totalCents >= 0`, `quantity > 0`, `totalCents == quantity * unitPriceCents`, `netTotalCents == grossSalesCents + additionsCents - exchangesCents`). Negative prices or negative quantities are rejected at the rule level.
5. **Historical Price & Closing Integrity**: Once a `monthlyClosing` reaches `status == 'finalized'`, normal updates are blocked. Only an explicit authorized reopen action (`status: 'open'`, `reopenedCount == existing().reopenedCount + 1`) may unlock it.
6. **Immutable Audit Logs**: `auditLogs` are strictly append-only (`allow update, delete: if false`).
7. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Unauthenticated Read on Clients**: `GET /clients/client_1` with `auth = null`.
2. **Unverified Email Write**: `CREATE /products/prod_1` with `email_verified = false`.
3. **Identity Spoofing (`ownerId` Mismatch)**: `CREATE /clients/client_1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
4. **Shadow Field Injection**: `CREATE /clients/client_1` including extra ghost field `"isAdmin": true` or `"creditLimit": 999999`.
5. **ID Poisoning (1.5KB Invalid Document ID)**: `CREATE /products/<1500-char-string>` or ID containing invalid characters.
6. **Negative Quantity / Negative Price Transaction**: `CREATE /transactions/tx_1` with `quantity: -5` or `unitPriceCents: -300`.
7. **Tampered Total Calculation**: `CREATE /transactions/tx_1` with `quantity: 10`, `unitPriceCents: 300`, `totalCents: 100` (`!= 3000`).
8. **Orphaned Transaction (Non-existent Client)**: `CREATE /transactions/tx_1` referencing `clientId: "non_existent"`.
9. **Finalized Closing Silent Mutation**: `UPDATE /monthlyClosings/c1_2026_12` changing `netTotalCents` while `existing().status == 'finalized'`.
10. **Audit Log Deletion / Tampering**: `DELETE /auditLogs/log_1` or `UPDATE /auditLogs/log_1`.
11. **PII Cross-User Read**: `GET /clients/client_1` or `GET /users/victim_uid` as a different authenticated user.
12. **Client-Spoofed Timestamp**: `CREATE /products/prod_1` with hardcoded `createdAt` instead of `request.time`.

# Security, Healthcare Governance & Compliance Readiness

> **Important:** HospitAI is engineered with privacy, security, and healthcare governance controls aligned with Zimbabwe's Cyber and Data Protection Act and international interoperability standards (HL7 FHIR R4, ICD-10). Formal regulatory certification requires an independent external assessment prior to production clinical go-live.

## Implemented Technical Controls
- **Authentication & Sessions**: `bcryptjs` password hashing, short-lived JWT access tokens + tracked refresh sessions (`UserSession`), device/IP logging (`LoginHistory`), brute-force account lockout (5 attempts -> 15 min lock), optional TOTP MFA with AES-256-GCM encrypted secrets, password reset, and user suspension.
- **Role & Tenant Isolation**: 20 distinct roles with granular permissions + PostgreSQL Row-Level Security (`enable_rls.sql`).
- **Tamper-Evident Audit Logging**: `AuditLog` maintains a cryptographic SHA-256 hash chain (`prevHash` -> `entryHash`), and `DataAccessLog` records patient record accesses.
- **AI & Clinical Safety**:
  - `clinical_assistance` agent returns `requiresClinicianReview: true` and prohibits autonomous diagnosis or prescribing.
  - `ceo_executive` agent is grounded strictly on live SQL/Prisma queries and explicitly separates **Actuals** from **ML Forecasts**.
  - ML models train exclusively on de-identified operational aggregates.
  - Sensitive voice commands require authenticated sessions and explicit confirmation.

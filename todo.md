# Backend Implementation Todo (NestJS + TypeORM + MongoDB)

## 0) Foundation, Standards, and Project Bootstrap
- [ ] Define monorepo/module boundaries and enforce feature-first backend structure (`src/modules/*`, `src/common/*`, `src/config/*`)
- [ ] Create base module contracts for each feature (`module.ts`, `controller.ts`, `service.ts`, `repository.ts`, `dto/*`, `entities/*`)
- [ ] Add global request validation (`ValidationPipe`) with whitelist, transform, and forbidNonWhitelisted enabled
- [ ] Add global serialization strategy (`ClassSerializerInterceptor`) and response envelope contract
- [ ] Define API versioning strategy (`/api/v1`) and enable URI-based versioning in Nest
- [ ] Configure global exception filter and domain error mapping strategy
- [ ] Configure MongoDB connection module with environment-driven options, retry, and connection health checks
- [ ] Define TypeORM naming strategy (collections, indexes, constraints) for consistent persistence naming
- [ ] Set base lint/format scripts and strict TypeScript config for backend
- [ ] Create `common` layer primitives: pagination DTOs, cursor DTOs, filter DTOs, sort enums, base response DTOs
- [ ] Add request context middleware (request-id, user-id, locale, ip, user-agent)
- [ ] Define event bus abstraction for domain events (in-process for MVP, external-ready for advanced)
- [ ] Add module-level README checklist stubs in `src/modules/*` to keep implementation traceable

## 1) Authentication & User Management
### 1.1 Auth Domain Model
- [ ] Create `User` entity/document with identity fields (email, username, passwordHash, status, roles, flags)
- [ ] Create `UserProfile` entity/document with bilingual profile fields and preferences
- [ ] Create `UserSetting` entity/document (privacy, notification preferences, locale, timezone)
- [ ] Create `AuthSession` entity/document (refresh token hash, device info, ip, userAgent, expiresAt, revokedAt)
- [ ] Create `PasswordResetToken` entity/document with token hash, expiresAt, consumedAt
- [ ] Create `EmailVerificationToken` entity/document with token hash, expiresAt, consumedAt
- [ ] Add indexes for unique login identifiers (`email`, `username`) and session lookups (`userId`, `expiresAt`)
- [ ] Add soft-delete strategy for users and profile-related resources

### 1.2 Auth Module Implementation (MVP)
- [ ] Implement `AuthModule` with `AuthController`, `AuthService`, `JwtStrategy`, `LocalStrategy`
- [ ] Implement registration endpoint with DTO validation, password hashing, unique checks, and email verification trigger
- [ ] Implement login endpoint with credential validation and access + refresh token issue flow
- [ ] Implement logout endpoint with session revocation and token invalidation strategy
- [ ] Implement token refresh endpoint using refresh token rotation and compromised-token detection
- [ ] Add JWT auth guard and role guard integration for protected endpoints
- [ ] Implement account status checks (inactive/suspended/banned) in auth flow
- [ ] Add brute-force protection hooks on login attempts (per IP + account)

### 1.3 User Module Implementation (MVP)
- [ ] Implement `UsersModule` with `UsersController`, `UsersService`, repository abstraction
- [ ] Add `GET /me`, `PATCH /me`, `PATCH /me/settings`, `PATCH /me/language` endpoints
- [ ] Implement profile update DTOs with field-level validation and normalization
- [ ] Implement language preference persistence (`en`/`fa`) and locale propagation to request context
- [ ] Add user self-service account actions (deactivate account, change password)

### 1.4 Auth Advanced
- [ ] Implement email verification workflow with signed one-time links and expiration enforcement
- [ ] Implement password reset request + confirm flows with token hashing and one-time consumption
- [ ] Add optional MFA extension points (TOTP/WebAuthn-ready interfaces)
- [ ] Add trusted device/session management endpoints (`GET /me/sessions`, `DELETE /me/sessions/:id`)
- [ ] Implement security audit events for auth-sensitive actions

## 2) Bilingual System (i18n)
### 2.1 i18n Infrastructure
- [ ] Add i18n module configuration with default locale `en`, fallback locale, and namespace support
- [ ] Implement language resolver chain (query -> cookie -> header -> user preference -> fallback)
- [ ] Add locale guard/interceptor to set request locale in context for every request
- [ ] Standardize translatable field shape (`{ en: string; fa: string }`) across DTOs/entities
- [ ] Define translation-ready validation decorators for bilingual DTO fields

### 2.2 RTL and Localization Readiness
- [ ] Add backend locale metadata endpoint (`GET /meta/localization`) exposing direction (`ltr`/`rtl`)
- [ ] Store locale display settings in user preferences for frontend consumption
- [ ] Ensure all user-facing messages/errors have translation keys and locale-aware interpolation

### 2.3 i18n Advanced
- [ ] Add admin translation management endpoints for dynamic content dictionaries
- [ ] Add localization cache and invalidation strategy for high-throughput reads
- [ ] Add missing-translation telemetry and reporting endpoint for QA/admin

## 3) Question & Answer System
### 3.1 Q&A Data Model
- [ ] Create `Question` entity/document with multilingual title/body, visibility, difficulty, author, status
- [ ] Create `Answer` entity/document with multilingual body, author, question reference, status
- [ ] Create `QuestionVersion` and `AnswerVersion` entities/documents for immutable edit history
- [ ] Create `QuestionFork` and `AnswerFork` entities/documents to track derivation lineage
- [ ] Create `AcceptedAnswer` relation field on question with consistency constraints
- [ ] Add indexes for feed/search (`createdAt`, `updatedAt`, `difficulty`, `visibility`, `authorId`)

### 3.2 Q&A Module (MVP)
- [ ] Implement `QuestionsModule` and `AnswersModule` with CRUD controllers/services/repositories
- [ ] Add create/update/delete question endpoints with ownership + role checks
- [ ] Add create/update/delete answer endpoints with ownership + role checks
- [ ] Implement question visibility rules (public/private) with policy checks
- [ ] Implement difficulty enum and validation (`easy`, `medium`, `hard`, `expert`)
- [ ] Implement accept/best-answer endpoint and enforce single accepted answer per question
- [ ] Add pagination endpoints for question feed, question answers, and user contributions

### 3.3 Q&A Advanced
- [ ] Implement optimistic locking or revision checks for concurrent edits
- [ ] Implement full versioning endpoints (`GET /questions/:id/versions`, rollback rules)
- [ ] Implement fork creation endpoints preserving parent lineage graph
- [ ] Add moderation status pipeline (`pending`, `approved`, `flagged`, `removed`)

## 4) Tagging System (Advanced)
### 4.1 Tag Data Model
- [ ] Create `Tag` entity/document with multilingual name/description, slug, metadata, difficulty profile
- [ ] Create `TagRelation` for hierarchical parent-child links and ancestry path support
- [ ] Create polymorphic `TagAssignment` model for questions and answers
- [ ] Add unique index on normalized tag slug and index on parent-child traversal fields

### 4.2 Tag Module (MVP)
- [ ] Implement tag CRUD endpoints and slug generation with collision handling
- [ ] Implement tag assignment/unassignment endpoints for questions and answers
- [ ] Add tag-based filtering in question/answer list endpoints
- [ ] Add tag stats counters (usage count, recent activity)

### 4.3 Tag Advanced
- [ ] Implement hierarchical traversal endpoints (children, parents, subtree)
- [ ] Implement tag recommendation service based on co-occurrence + user history
- [ ] Implement tag difficulty metadata updates from aggregated performance analytics
- [ ] Add moderation flow for tag merge/alias/deprecation

## 5) Bookmark & Collection System
### 5.1 Bookmark/Collection Data Model
- [ ] Create `Bookmark` entity/document with polymorphic target (question/answer/document/thread)
- [ ] Create `CollectionFolder` entity/document with tree fields (`parentId`, path/depth, order)
- [ ] Create `Collection` entity/document with folder relation, visibility, pinned flag, notes
- [ ] Create `CollectionItem` join model with ordered position and metadata
- [ ] Create `SmartCollectionRule` model for auto-generated collections from user activity
- [ ] Add indexes for user-scoped lookups and folder tree traversal

### 5.2 Bookmark/Collection Module (MVP)
- [ ] Implement bookmark create/remove/list endpoints with target existence validation
- [ ] Implement folder tree CRUD endpoints with cycle prevention validation
- [ ] Implement collection CRUD endpoints and attach items endpoints
- [ ] Implement drag-drop reorder endpoint with stable position updates
- [ ] Implement pin/unpin collections endpoint
- [ ] Implement notes CRUD for collections

### 5.3 Bookmark/Collection Advanced
- [ ] Implement smart collection generation scheduler and rule evaluator
- [ ] Implement smart collection refresh endpoint and background recomputation jobs
- [ ] Add collection import/export endpoint contracts for portability

## 6) Knowledge Base (Threads & Documents)
### 6.1 Knowledge Data Model
- [ ] Create `KnowledgeThread` entity/document with nested threading support (parentId, path/depth)
- [ ] Create `Document` entity/document with rich text payload, metadata, and author ownership
- [ ] Create `DocumentVersion` entity/document with immutable snapshots
- [ ] Create `DocumentComment` model for inline comments anchored by ranges/blocks
- [ ] Create `Mention` model with source type/id, mentioned user, and resolution state
- [ ] Create link models between documents, questions, tags, and bookmarks

### 6.2 Knowledge Module (MVP)
- [ ] Implement thread CRUD endpoints with infinite-depth hierarchy rules
- [ ] Implement document CRUD endpoints with validation/sanitization of rich text payload
- [ ] Implement mention parsing pipeline and mention notification event emit
- [ ] Implement inline comment endpoints with permission checks
- [ ] Implement attach document to bookmark endpoint
- [ ] Implement link/unlink document to question/tag endpoints

### 6.3 Knowledge Advanced
- [ ] Implement document clone/fork endpoint preserving origin metadata
- [ ] Implement document version history and diff endpoints
- [ ] Add collaborative editing integration interfaces (OT/CRDT provider abstraction)

## 7) Collaboration System
### 7.1 Collaboration Data Model
- [ ] Create `Share` entity/document for shared resources with principal (user/team), permission, scope
- [ ] Create `CollaborationInvite` model with token, inviter, invitee, status, expiration
- [ ] Create `Comment` entity/document for Q&A and knowledge resources with moderation state
- [ ] Create `Vote` model with polymorphic target and unique `(userId, targetId, targetType)` constraint

### 7.2 Collaboration Module (MVP)
- [ ] Implement share resource endpoint for collections/documents/exams
- [ ] Implement invite create/accept/decline/revoke endpoints
- [ ] Implement permission middleware for `read`/`write`/`admin` collaborative roles
- [ ] Implement comments CRUD endpoints on questions and answers
- [ ] Implement upvote/downvote endpoints with idempotent update semantics

### 7.3 Collaboration Advanced
- [ ] Implement permission inheritance strategy for nested resources
- [ ] Implement real-time collaboration event contracts (WebSocket gateway interfaces only)
- [ ] Implement anti-abuse checks for voting/comment spam

## 8) Exam System
### 8.1 Exam Data Model
- [ ] Create `Exam` entity/document with owner, visibility, settings, status
- [ ] Create `ExamSection` model with title, ordering, question allocation
- [ ] Create `ExamQuestion` join model with section mapping, weight, order
- [ ] Create `ExamInvite` model for invited users and invitation state
- [ ] Create `ExamSession` model for runtime session state and timing
- [ ] Create `ExamSubmission` model with answers payload and grading metadata
- [ ] Create `ExamResult` model with scores, breakdown, and attempt metadata

### 8.2 Exam Module (MVP)
- [ ] Implement exam CRUD endpoints and visibility policies
- [ ] Implement section CRUD and section ordering endpoints
- [ ] Implement add/remove/reorder question endpoints for exams
- [ ] Implement invite user endpoints for private exams
- [ ] Implement start exam session endpoint with lock rules and timer start
- [ ] Implement submit exam answers endpoint with payload validation and submission finalization
- [ ] Implement attempts list and result retrieval endpoints

### 8.3 Exam Advanced
- [ ] Implement timed exam auto-expiry and forced submission job
- [ ] Implement question shuffle strategy with deterministic seed per session
- [ ] Implement auto-grading pipeline for objective questions
- [ ] Implement manual grading endpoints and rubric support for subjective answers
- [ ] Implement anti-cheat telemetry hooks (tab switches, timing anomalies, event stream stubs)

## 9) Interview Simulation Mode
### 9.1 Simulation Data Model
- [ ] Create `InterviewTemplate` model with configuration presets
- [ ] Create `InterviewSession` model with mode (`solo`, `multiplayer`), timing, and state transitions
- [ ] Create `InterviewRound` model with randomized question selection metadata
- [ ] Create `InterviewResponse` model with text/voice reference and evaluation fields
- [ ] Create `CompetitionMatch` model for multiplayer pairing and ranking outputs

### 9.2 Simulation Module (MVP)
- [ ] Implement create/start/stop interview session endpoints
- [ ] Implement randomized question set generator with constraints by tags/difficulty
- [ ] Implement solo mode flow endpoints and session progress tracking
- [ ] Implement multiplayer lobby/matchmaking contracts (REST + gateway-ready service contracts)
- [ ] Implement session timeline event storage for replay and analytics

### 9.3 Simulation Advanced
- [ ] Define voice answer ingestion interfaces (file reference + transcription hook only)
- [ ] Implement AI interviewer integration hooks (provider abstraction, prompt templates, callback events)
- [ ] Implement post-session feedback generation pipeline contract

## 10) Learning Engine
### 10.1 Learning Data Model
- [ ] Create `LearningProfile` model with per-user learning state
- [ ] Create `SpacedRepetitionItem` model with easiness, interval, dueAt, stability metrics
- [ ] Create `TagPerformance` model with rolling accuracy, speed, confidence by topic
- [ ] Create `Recommendation` model for daily practice suggestions and rationale tags
- [ ] Create `WeaknessSignal` model capturing recurring failure patterns

### 10.2 Learning Engine Module (MVP)
- [ ] Implement spaced repetition scheduler service and due item generation endpoint
- [ ] Implement performance aggregation jobs from questions/exams/interviews
- [ ] Implement daily recommendation endpoint based on due items + weak tags
- [ ] Implement weakness detection service with threshold-based signals
- [ ] Implement adaptive difficulty selector for next-question recommendations

### 10.3 Learning Engine Advanced
- [ ] Add experimentation flags for recommendation algorithms (A/B bucket support)
- [ ] Add model recalibration jobs and drift detection telemetry
- [ ] Add feedback loop endpoint (`recommendation accepted/rejected`) for ranking quality

## 11) Gamification System
### 11.1 Gamification Data Model
- [ ] Create `XpTransaction` model with source action, amount, and idempotency key
- [ ] Create `UserLevel` model with current XP, level, and progression thresholds
- [ ] Create `Badge` and `UserBadge` models with unlock criteria and unlock timestamps
- [ ] Create `Streak` model with daily activity windows and freeze counters
- [ ] Create `LeaderboardSnapshot` model for global/topic rankings

### 11.2 Gamification Module (MVP)
- [ ] Implement XP award service integrated with domain events
- [ ] Implement level progression rules and level-up events
- [ ] Implement badge criteria evaluator and award endpoint/job
- [ ] Implement streak updater tied to daily activity checkpoints
- [ ] Implement leaderboard read endpoints (global + per-topic)

### 11.3 Gamification Advanced
- [ ] Implement periodic leaderboard snapshot jobs and cache strategy
- [ ] Add anti-gaming rules (rate caps, duplicate action suppression, anomaly detection)
- [ ] Add seasonal leaderboard reset mechanics and archive retrieval

## 12) Analytics Dashboard
### 12.1 Analytics Data Model
- [ ] Create `UserActivityEvent` model with event type, actor, metadata, timestamp
- [ ] Create `TopicAnalytics` aggregate model by user/tag/time bucket
- [ ] Create `AccuracyMetric` and `TimeSpentMetric` aggregates with denormalized dimensions
- [ ] Create `ProgressSnapshot` model for trend series storage

### 12.2 Analytics Module (MVP)
- [ ] Implement event ingestion endpoint/service and validation schema
- [ ] Implement aggregation jobs (daily/weekly/monthly) for user/topic metrics
- [ ] Implement dashboard endpoints: activity, topic performance, accuracy, time spent, progress trend
- [ ] Implement date-range filtering and comparison period support
- [ ] Implement admin analytics endpoints for platform-wide metrics

### 12.3 Analytics Advanced
- [ ] Implement near-real-time materialized views for high-demand dashboard widgets
- [ ] Add analytics export endpoints (CSV/JSON) with access controls
- [ ] Add cohort analytics by role/language/engagement segment

## 13) Knowledge Graph
### 13.1 Graph Data Model
- [ ] Create `GraphNode` model supporting node types (question, tag, document, concept)
- [ ] Create `GraphEdge` model with typed relations and confidence/weight
- [ ] Add versioning metadata for graph evolution and merge provenance
- [ ] Add indexes for outbound/inbound edge traversal and relation-type filters

### 13.2 Graph Module (MVP)
- [ ] Implement graph node/edge CRUD endpoints (admin/system scoped)
- [ ] Implement link creation between questions, tags, documents
- [ ] Implement query endpoint for related content traversal (depth-limited BFS/DFS)
- [ ] Implement integrity checks preventing invalid edge type pairs

### 13.3 Graph Advanced
- [ ] Implement recommendation endpoint based on weighted graph proximity
- [ ] Implement graph maintenance jobs (orphan cleanup, edge reweighting)
- [ ] Implement graph import/export endpoints for offline processing

## 14) Notification System
### 14.1 Notification Data Model
- [ ] Create `Notification` model with type, actor, target, payload, read state, channel
- [ ] Create `NotificationPreference` model per user/event type/channel
- [ ] Create `NotificationDelivery` model for delivery attempts and outcomes

### 14.2 Notification Module (MVP)
- [ ] Implement in-app notification creation service from domain events
- [ ] Implement notification list endpoint with pagination and filters
- [ ] Implement read/unread/mark-all-read endpoints
- [ ] Implement mention/invite/exam event notification templates

### 14.3 Notification Advanced
- [ ] Implement digest batching jobs (daily/weekly summaries)
- [ ] Implement channel abstraction for email/push integration later
- [ ] Implement notification deduplication and throttling policies

## 15) Activity Log / Audit System
### 15.1 Audit Data Model
- [ ] Create `AuditLog` model with actor, action, resource type/id, changeset, ip, user-agent, timestamp
- [ ] Create retention policy metadata for archival/deletion jobs
- [ ] Add indexes for actor/time/resource-based admin queries

### 15.2 Audit Module (MVP)
- [ ] Implement audit event publisher in all mutating services
- [ ] Implement user activity history endpoint (`GET /me/activity`)
- [ ] Implement admin audit query endpoint with filters and pagination
- [ ] Implement masking rules for sensitive fields in stored changesets

### 15.3 Audit Advanced
- [ ] Implement immutable write pipeline for critical audit actions
- [ ] Implement archival jobs and cold-storage adapter interface
- [ ] Add tamper-detection checksum fields for high-risk records

## 16) Admin Panel Backend APIs
### 16.1 Admin Access and Scopes
- [ ] Define admin scope matrix (`users:read`, `users:write`, `content:moderate`, `audit:read`, etc.)
- [ ] Implement admin JWT claims mapping and scope guard
- [ ] Implement admin session timeout and step-up authentication hooks

### 16.2 Admin Feature APIs (MVP)
- [ ] Implement user management endpoints (list, detail, role update, suspend, ban, restore)
- [ ] Implement question/answer moderation endpoints (approve, reject, remove, restore)
- [ ] Implement report handling endpoints with assignment and status workflow
- [ ] Implement tag moderation endpoints (merge, alias, lock)
- [ ] Implement admin dashboard summary metrics endpoint

### 16.3 Admin Advanced
- [ ] Implement bulk moderation actions with background processing
- [ ] Implement admin notes and internal moderation history trails
- [ ] Implement SLA metrics endpoints for moderation throughput

## 17) AI Features (Backend Hooks + Services)
### 17.1 AI Integration Base
- [ ] Create `AiProvider` abstraction (chat/generation/evaluation/recommendation interfaces)
- [ ] Create `AiJob` model for async requests, statuses, retries, and provider metadata
- [ ] Implement secure prompt template registry with versioning
- [ ] Implement provider config module with per-feature model selection

### 17.2 AI Features (MVP)
- [ ] Implement AI-generated question endpoint with tag/difficulty constraints
- [ ] Implement AI-generated answer draft endpoint tied to question context
- [ ] Implement answer evaluation endpoint returning rubric-based scoring payload
- [ ] Implement interview feedback endpoint using simulation session data
- [ ] Implement personalized recommendation endpoint combining AI + learning signals

### 17.3 AI Advanced
- [ ] Implement async queue processing for long-running AI tasks
- [ ] Implement response quality feedback capture and continuous prompt tuning pipeline
- [ ] Implement safety filters and policy enforcement for generated content

## 18) Permissions & Access Control
### 18.1 RBAC + Resource Policy
- [ ] Define role hierarchy (`user`, `moderator`, `admin`) with inherited permissions
- [ ] Define resource ownership and collaborator permission matrix
- [ ] Implement `PoliciesModule` and policy handlers per resource type
- [ ] Implement centralized authorization decorator + guard + policy checker service

### 18.2 Access Control Implementation (MVP)
- [ ] Enforce role checks on privileged routes
- [ ] Enforce resource-level checks on question/answer/document/collection/exam actions
- [ ] Enforce visibility checks (`public`, `private`, `shared`) on read endpoints
- [ ] Add permission unit tests per protected endpoint/service action

### 18.3 Access Control Advanced
- [ ] Implement policy caching with invalidation on membership/permission changes
- [ ] Implement ABAC-ready extension points (contextual attributes, time/location constraints)
- [ ] Implement access decision audit trail for sensitive resources

## 19) Database & Architecture
### 19.1 Persistence Strategy
- [ ] Define document schema boundaries and relation strategies for MongoDB with TypeORM
- [ ] Define repository interfaces for each aggregate root to decouple services from ORM details
- [ ] Implement transaction-like consistency patterns where multi-document writes are needed
- [ ] Define soft-delete conventions (`deletedAt`, `deletedBy`) and filtered repository defaults

### 19.2 Indexing and Performance
- [ ] Add compound indexes for top query patterns (feed, analytics, search filters, ownership)
- [ ] Add TTL indexes for expiring tokens/sessions/invites where applicable
- [ ] Add sparse/partial indexes for optional fields with heavy filtering
- [ ] Benchmark critical query paths and document baseline p95/p99 targets

### 19.3 Migrations and Data Evolution
- [ ] Configure TypeORM migrations for MongoDB-compatible schema evolution workflows
- [ ] Implement migration naming conventions and rollback strategy
- [ ] Add seed scripts for roles, default settings, sample tags, and admin bootstrap
- [ ] Add data backfill jobs for newly introduced computed fields

## 20) API Design
### 20.1 REST Standards
- [ ] Define endpoint naming conventions, status code mapping, and error payload contract
- [ ] Standardize list endpoints with pagination (`page/limit` and cursor-ready fallback)
- [ ] Standardize filtering DTOs for tags, difficulty, visibility, status, date ranges
- [ ] Standardize sorting parameters with allowlisted fields

### 20.2 API Hardening
- [ ] Implement route-level rate limiting policies (auth, write actions, AI endpoints)
- [ ] Implement idempotency keys for critical create actions (submissions, payments-ready flows)
- [ ] Implement ETag/If-None-Match for heavy read endpoints where beneficial
- [ ] Add OpenAPI decorators for all endpoints and DTO schemas

### 20.3 API Advanced
- [ ] Implement API deprecation headers and sunset policy support
- [ ] Implement request/response schema version compatibility tests
- [ ] Add cursor pagination for high-scale feeds and activity logs

## 21) Testing
### 21.1 Unit Testing
- [ ] Create unit tests for all services with mocked repositories/providers
- [ ] Add edge-case tests for validation, auth, authorization, and policy checks
- [ ] Add unit tests for schedulers/recommendation logic/scoring algorithms

### 21.2 Integration Testing
- [ ] Create integration test setup using test database and isolated fixtures
- [ ] Add integration tests for modules: auth, users, Q&A, tags, collections, exams
- [ ] Add integration tests for domain event emission and side effects

### 21.3 E2E Testing
- [ ] Create end-to-end test suite for critical flows (register/login/reset, ask/answer, exam session)
- [ ] Add role-based and visibility-based access scenario tests
- [ ] Add i18n behavior tests (locale resolution and fallback)
- [ ] Add failure-path tests (rate-limit, invalid tokens, forbidden resources)

## 22) Infrastructure & Production
### 22.1 Configuration & Secrets
- [ ] Implement typed configuration module with schema validation for env vars
- [ ] Separate env profiles (`development`, `test`, `staging`, `production`)
- [ ] Add secrets management integration points and secure default handling

### 22.2 Observability & Reliability
- [ ] Implement structured logging with request-id correlation
- [ ] Add health check endpoints (app, db, queues/providers)
- [ ] Add metrics instrumentation (HTTP latency, error rates, queue timings)
- [ ] Add centralized error handling and alerting hooks

### 22.3 Deployment Readiness
- [ ] Add production Dockerfile and Docker Compose for local parity
- [ ] Add CI pipeline steps: lint, test, build, migration checks
- [ ] Add CD-ready scripts for migration run and rollback
- [ ] Add readiness/liveness probe endpoints for orchestrators

## 23) Security, Compliance, and Data Governance
### 23.1 Security Baseline (MVP)
- [ ] Enforce password hashing policy and secret rotation checklist
- [ ] Add CORS, helmet, and payload size guards
- [ ] Add input sanitization for rich text and markdown fields
- [ ] Add sensitive field encryption strategy for at-rest high-risk data

### 23.2 Privacy & Governance (Advanced)
- [ ] Implement data export endpoint for user-owned data
- [ ] Implement account deletion workflow with cascading anonymization rules
- [ ] Implement retention schedules and purge jobs for expired/nonessential data
- [ ] Add audit coverage checklist for privacy-critical actions

## 24) Delivery Plan (MVP -> Advanced)
### 24.1 MVP Milestone
- [ ] Deliver foundation + auth/users + i18n base + Q&A CRUD + tags basic + bookmarks basic + permissions baseline
- [ ] Deliver exam core flow + notifications basic + audit logs + admin essential moderation
- [ ] Deliver testing baseline (unit/integration/e2e smoke) and production baseline (docker + CI)

### 24.2 Post-MVP Milestone
- [ ] Deliver advanced collaboration, knowledge docs versioning/forking, smart collections
- [ ] Deliver learning engine, gamification, analytics enhancements, graph relations/recommendations
- [ ] Deliver AI async workflows, advanced rate limiting/caching, and observability maturity

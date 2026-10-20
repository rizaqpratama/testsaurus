# **Testsaurus Backend Architecture Standard**

**Status:** Proposal  
**Scope:** `backend/`  
**Architecture Style:** Modular Monolith \+ Hexagonal Architecture \+ Vertical Slice Architecture  
**Framework:** NestJS  
**Persistence:** PostgreSQL \+ TypeORM

---

# **1\. Purpose**

This document defines the canonical architecture for the Testsaurus backend.

Its goals are:

* keep business capabilities clearly separated;  
* prevent large generic service classes from accumulating unrelated behavior;  
* make new features easy to locate and modify;  
* keep NestJS as a composition framework rather than the architecture itself;  
* isolate external systems behind explicit boundaries;  
* allow simple features to remain simple without changing architectural patterns as they grow;  
* make the codebase predictable for both engineers and coding agents.

The architecture must remain consistent regardless of feature complexity.

A simple feature and a complex feature use the same structural model.

Complexity may increase the number of files inside a slice, but must not require changing architectural style.

---

# **2\. Architectural Model**

Testsaurus uses three complementary concepts.

## **2.1 Modular Monolith**

The backend is deployed as one application, but internally separated into business-oriented bounded contexts.

Examples:

* Test Management  
* Test Execution  
* Intelligence  
* Identity

Each bounded context owns its internal implementation.

Cross-context access must go through an explicitly exposed public contract.

---

## **2.2 Hexagonal Architecture**

Hexagonal Architecture defines dependency boundaries.

The primary hexagon is the **bounded context**, not an individual use case.

A bounded context consists of:

```
┌─────────────────────────────────────┐
│            Bounded Context          │
│                                     │
│   Features / Application            │
│              │                      │
│              ▼                      │
│            Domain                   │
│              │                      │
│            Ports                    │
│              │                      │
│              ▼                      │
│           Adapters                  │
│                                     │
└─────────────────────────────────────┘
```

External systems and infrastructure live outside the business core and are accessed through adapters.

Ports must be introduced where they provide a real architectural boundary.

Do not create ports merely to satisfy an architectural pattern.

Typical port candidates include:

* GitHub  
* Bamboo  
* Jira  
* object storage  
* LLM providers  
* embedding providers  
* external authentication systems  
* cross-context contracts when appropriate

Simple persistence access does not automatically require a repository port.

---

# **3\. Vertical Slice Architecture**

Business operations are organized by **use case**, not technical layer.

Instead of organizing code globally as:

```
controllers/
services/
repositories/
dto/
```

Testsaurus organizes behavior as:

```
features/
├── create-test-run/
├── get-test-run/
├── trigger-execution/
├── ingest-result/
└── archive-test-run/
```

Each slice contains everything specific to that operation.

Example:

```
create-test-run/
├── create-test-run.controller.ts
├── create-test-run.use-case.ts
├── create-test-run.dto.ts
└── create-test-run.spec.ts
```

A more complex slice may grow naturally:

```
trigger-execution/
├── trigger-execution.controller.ts
├── trigger-execution.use-case.ts
├── trigger-execution.dto.ts
├── trigger-execution.policy.ts
├── trigger-execution.mapper.ts
└── trigger-execution.spec.ts
```

The architecture does not change when complexity grows.

The slice simply gains additional collaborators.

---

# **4\. Top-Level Backend Structure**

The target backend structure is:

```
backend/src/
├── test-management/
├── test-execution/
├── intelligence/
├── identity/
├── platform/
├── shared/
├── app.module.ts
└── main.ts
```

Business contexts must be named after business capabilities rather than technologies.

Do not create top-level modules named after implementation technologies such as:

```
github/
jira/
embedding/
typeorm/
openai/
```

unless they belong to platform infrastructure.

Technology-specific implementations should normally live as adapters inside the bounded context that uses them.

---

# **5\. Bounded Contexts**

## **5.1 Test Management**

Owns test definition and organization.

Expected responsibilities include:

* projects  
* folders  
* test cases  
* test suites  
* tags  
* reusable or embedded scenarios  
* test metadata  
* test organization  
* project-level test configuration

Example:

```
test-management/
├── test-management.module.ts
├── public/
├── domain/
├── features/
└── adapters/
```

Possible slices:

```
features/
├── create-project/
├── update-project/
├── create-folder/
├── move-test-case/
├── create-test-case/
├── update-test-case/
├── duplicate-test-case/
├── reorder-test-cases/
├── create-test-suite/
└── create-tag/
```

---

## **5.2 Test Execution**

Owns execution of tests and execution results.

Responsibilities include:

* test runs  
* test run items  
* execution state  
* execution history  
* manual execution  
* automated execution  
* result ingestion  
* artifacts  
* snapshots  
* CI execution  
* archival of test runs

Example:

```
test-execution/
├── test-execution.module.ts
├── public/
├── domain/
├── features/
└── adapters/
```

Possible slices:

```
features/
├── create-test-run/
├── get-test-run/
├── add-test-run-items/
├── update-test-run-item/
├── trigger-execution/
├── ingest-results/
├── upload-artifact/
├── post-jira-comment/
├── sync-snapshots/
├── list-executions/
└── archive-test-run/
```

This context is expected to be one of the most workflow-heavy areas of Testsaurus.

---

## **5.3 Intelligence**

Owns AI-assisted behavior.

Responsibilities include:

* AI chat  
* test generation  
* retrieval  
* product knowledge  
* prompt management  
* generation profiles  
* LLM model configuration  
* semantic search  
* embeddings  
* AI orchestration

Example:

```
intelligence/
├── intelligence.module.ts
├── public/
├── domain/
├── features/
└── adapters/
```

Potential adapters:

```
adapters/
├── llm/
│   ├── openai/
│   ├── anthropic/
│   └── gemini/
├── embedding/
└── vector-search/
```

LangGraph belongs inside the Intelligence context.

LangGraph is an orchestration implementation, not a top-level architectural boundary.

---

## **5.4 Identity**

Owns users, authorization, and credentials.

Responsibilities include:

* users  
* project membership  
* roles  
* API keys  
* authentication integration  
* authorization scopes  
* credential management

Example:

```
identity/
├── identity.module.ts
├── public/
├── domain/
├── features/
└── adapters/
```

Authentication and authorization guards belong here rather than in a generic `common/` directory.

---

## **5.5 Platform**

Platform contains technical infrastructure shared by bounded contexts.

Example:

```
platform/
├── database/
├── storage/
├── scheduling/
├── crypto/
├── http/
├── logging/
└── observability/
```

Platform must not contain business rules.

A useful rule is:

> If removing a specific Testsaurus business capability would make the code meaningless, it probably does not belong in Platform.

---

# **6\. Standard Bounded Context Structure**

Every bounded context follows the same high-level structure.

```
<context>/
├── <context>.module.ts
├── public/
├── domain/
├── features/
└── adapters/
```

Not every directory must contain files immediately.

Empty architectural layers should not be populated with placeholder abstractions.

---

# **7\. `features/`**

`features/` contains application use cases.

One business operation equals one slice.

Examples:

```
features/
├── create-test-case/
├── update-test-case/
├── create-test-run/
├── trigger-execution/
└── generate-test-cases/
```

The default use-case naming convention is:

```
<action>-<subject>.use-case.ts
```

Example:

```
create-test-run.use-case.ts
```

Preferred class name:

```
@Injectable()
export class CreateTestRunUseCase {
  async execute(input: CreateTestRunInput) {
    // ...
  }
}
```

Use `execute()` as the standard entry point unless there is a compelling reason otherwise.

Avoid generic classes such as:

```
TestRunsService
TestCasesService
ProjectsService
AiService
```

These names tend to become dumping grounds for unrelated behavior.

---

# **8\. Controllers**

Controllers belong to the slice they expose.

Example:

```
features/
└── create-test-run/
    ├── create-test-run.controller.ts
    ├── create-test-run.use-case.ts
    └── create-test-run.dto.ts
```

Controllers must remain thin.

Their responsibilities are limited to:

* routing;  
* request parsing;  
* DTO validation;  
* authentication/authorization metadata;  
* invoking a use case;  
* translating obvious HTTP concerns.

Business logic must not live in controllers.

Example:

```
@Controller('test-runs')
export class CreateTestRunController {
  constructor(
    private readonly createTestRun: CreateTestRunUseCase,
  ) {}

  @Post()
  create(@Body() dto: CreateTestRunDto) {
    return this.createTestRun.execute(dto);
  }
}
```

---

# **9\. Domain Layer**

`domain/` contains concepts and rules shared by multiple use cases in the same bounded context.

Examples:

```
domain/
├── test-run.ts
├── execution-status.ts
├── execution-policy.ts
├── test-run.errors.ts
└── ports/
```

Do not move code into `domain/` merely because it looks reusable.

Code should normally start inside its feature slice.

Promote it into `domain/` when it becomes a stable concept shared across multiple use cases.

This keeps the domain layer intentional rather than becoming another generic utility directory.

---

# **10\. Domain Models and TypeORM**

Testsaurus does not require strict separation between persistence models and domain models everywhere.

Existing TypeORM entities may continue to serve as persistence/domain data models where appropriate.

Do not introduce:

```
TagEntity
TagDomainModel
TagMapper
TagRepositoryPort
TypeOrmTagRepository
```

for a simple CRUD entity unless there is actual domain behavior requiring the separation.

Pure domain models should be introduced when they provide measurable value, particularly for complex aggregates or business rules.

Likely candidates include:

* TestRun execution behavior  
* complex scheduling behavior  
* AI workflow policies  
* complex authorization policy

Architecture must serve the codebase rather than ceremony.

---

# **11\. Ports**

Ports define capabilities required by the application or domain without depending on a concrete technology.

Example:

```
export interface CiRunner {
  trigger(
    input: TriggerExecutionInput,
  ): Promise<ExecutionResult>;
}
```

Possible implementations:

```
adapters/
└── ci/
    ├── github-ci-runner.adapter.ts
    └── bamboo-ci-runner.adapter.ts
```

Ports are appropriate when:

* multiple implementations already exist;  
* multiple implementations are reasonably expected;  
* the dependency is external;  
* isolation substantially improves testability;  
* the dependency represents a stable architectural boundary.

Ports should not be created automatically for every class.

---

# **12\. Adapters**

Adapters contain concrete implementations of ports and external integration code.

Examples:

```
adapters/
├── ci/
│   ├── github-ci-runner.adapter.ts
│   └── bamboo-ci-runner.adapter.ts
├── issue-tracker/
│   └── jira-issue-tracker.adapter.ts
├── storage/
│   └── s3-artifact-storage.adapter.ts
└── persistence/
```

Adapters may depend on:

* SDKs  
* HTTP clients  
* TypeORM  
* AWS APIs  
* GitHub APIs  
* Jira APIs  
* Bamboo APIs  
* LLM provider SDKs

Business logic must not depend directly on these technologies when a meaningful port boundary exists.

---

# **13\. Cross-Context Communication**

Internal implementation of a bounded context is private by default.

A context must not directly import another context's:

* entity;  
* internal use case;  
* repository;  
* internal service;  
* adapter.

Forbidden example:

```
import { TestCasesService }
  from '../../test-management/test-cases/test-cases.service';
```

Cross-context synchronous access must go through the owning context's `public/` contract.

Example:

```
test-management/
└── public/
    ├── test-management.facade.ts
    └── test-management.types.ts
```

Example API:

```
export interface TestManagementFacade {
  getTestCase(id: number): Promise<TestCaseSnapshot>;

  getTestCases(ids: number[]): Promise<TestCaseSnapshot[]>;
}
```

The public contract should expose the minimum capability required by other contexts.

Do not expose internal repositories or entities merely for convenience.

---

# **14\. Events**

Events may be used when synchronous cross-context coupling is unnecessary.

Examples:

```
TestCaseCreated
TestCaseUpdated
TestRunCompleted
ExecutionStarted
ExecutionCompleted
```

Prefer events for side effects that should not be part of the primary transaction.

Do not introduce an event bus for operations that are naturally synchronous.

Events are an architectural tool, not a default communication mechanism.

---

# **15\. NestJS Modules**

NestJS modules are composition boundaries.

They are not equivalent to every business entity or feature.

Top-level application composition should remain small.

Target:

```
@Module({
  imports: [
    PlatformModule,
    IdentityModule,
    TestManagementModule,
    TestExecutionModule,
    IntelligenceModule,
  ],
})
export class AppModule {}
```

Avoid returning to:

```
ProjectsModule
FoldersModule
TagsModule
TestCasesModule
TestSuitesModule
GithubModule
JiraModule
EmbeddingModule
...
```

as peer modules in `AppModule`.

Feature-specific controllers and providers are registered by their owning bounded-context module.

---

# **16\. Dependencies**

The expected dependency direction is approximately:

```
                Platform
                   ▲
                   │
          ┌────────┼────────┐
          │        │        │
      Identity   Test     Intelligence
               Management
                   ▲
                   │
              Test Execution
```

This diagram represents conceptual ownership, not an absolute compile-time hierarchy.

The essential rules are:

* business contexts may depend on Platform;  
* external systems are accessed through adapters;  
* context internals are private;  
* cross-context access uses public contracts;  
* circular dependencies between bounded contexts are prohibited.

`forwardRef()` must not be used to hide architectural cycles.

If two contexts require each other, redesign the boundary.

---

# **17\. Shared Code**

`shared/` must remain small.

Valid examples:

* pure utility functions;  
* generic types;  
* framework-neutral primitives;  
* generic errors;  
* small language-level helpers.

Invalid examples:

```
shared/test-case-utils.ts
shared/github-helper.ts
shared/user-permissions.ts
shared/test-run-service.ts
```

Those concepts have domain owners and belong inside their bounded contexts.

Do not use `shared/` or `common/` as a dumping ground.

---

# **18\. DTOs**

DTOs belong to the slice that consumes them.

Preferred:

```
features/
└── create-test-run/
    ├── create-test-run.controller.ts
    ├── create-test-run.dto.ts
    └── create-test-run.use-case.ts
```

Avoid global directories such as:

```
dto/
controllers/
services/
```

unless they exist within a very narrow architectural boundary.

---

# **19\. Query and Command Naming**

Testsaurus does not require `@nestjs/cqrs`.

Simple NestJS dependency injection is preferred unless a real need for a command/event bus appears.

Conceptually, operations may still be classified as:

* commands: change state;  
* queries: read state.

Examples:

```
CreateTestRunUseCase
UpdateTestCaseUseCase
TriggerExecutionUseCase

GetTestRunUseCase
SearchTestCasesUseCase
ListExecutionsUseCase
```

Use `UseCase` as the default suffix rather than introducing `Handler` unless an actual dispatch mechanism is used.

---

# **20\. Persistence**

Direct TypeORM repository access inside a use case is allowed when:

* persistence is straightforward;  
* no domain abstraction is gained by wrapping it;  
* the repository is not crossing a bounded-context boundary.

Example:

```
@Injectable()
export class CreateTagUseCase {
  constructor(
    @InjectRepository(Tag)
    private readonly tags: Repository<Tag>,
  ) {}

  execute(input: CreateTagInput) {
    return this.tags.save(input);
  }
}
```

Introduce a repository port when:

* persistence behavior is complex;  
* aggregate loading rules matter;  
* persistence must be isolated from domain logic;  
* multiple implementations exist;  
* testing benefits materially from the abstraction.

Repository ports are therefore deliberate, not mandatory.

---

# **21\. Testing Strategy**

Tests should follow the vertical slice.

Example:

```
create-test-run/
├── create-test-run.controller.ts
├── create-test-run.dto.ts
├── create-test-run.use-case.ts
└── create-test-run.spec.ts
```

Prefer unit tests for:

* business rules;  
* use-case behavior;  
* policies;  
* domain behavior.

Use integration tests for:

* database behavior;  
* TypeORM queries;  
* external adapters;  
* authentication;  
* cross-module contracts.

Use E2E tests for critical user and release flows.

Testing should validate observable behavior rather than internal implementation structure.

---

# **22\. Feature Growth**

A core property of this architecture is that a feature can grow without changing architectural style.

Initial implementation:

```
create-tag/
├── create-tag.controller.ts
├── create-tag.use-case.ts
└── create-tag.spec.ts
```

Later:

```
create-tag/
├── create-tag.controller.ts
├── create-tag.dto.ts
├── create-tag.use-case.ts
├── create-tag.policy.ts
├── create-tag.mapper.ts
└── create-tag.spec.ts
```

If a concept becomes shared across slices, promote it into `domain/`.

Do not redesign the architecture because a feature became complex.

---

# **23\. Anti-Patterns**

The following patterns should be avoided.

## **Generic domain services**

Avoid:

```
TestRunsService
TestCasesService
ProjectsService
AiService
```

when the class contains multiple unrelated use cases.

---

## **Technology-oriented top-level modules**

Avoid:

```
GithubModule
JiraModule
EmbeddingModule
OpenAiModule
```

when the technology exists only to support a business capability.

Prefer adapters owned by the relevant bounded context.

---

## **Cross-context repository access**

A bounded context must not directly query another context's repository for convenience.

Use its public API.

---

## **Common dumping ground**

Avoid accumulating business logic under:

```
common/
helpers/
utils/
shared/
```

Every business concept should have an owner.

---

## **Premature abstraction**

Do not introduce ports, factories, mappers, or domain models solely to satisfy an architectural diagram.

Every abstraction should solve a real boundary or complexity problem.

---

## **Circular NestJS dependencies**

Do not solve architectural cycles using:

```
forwardRef()
```

Redesign context ownership instead.

---

# **24\. Migration Strategy**

The existing backend must be migrated incrementally.

Do not perform a single large rewrite.

## **Phase 1: Establish bounded contexts**

Create:

```
test-management/
test-execution/
intelligence/
identity/
platform/
shared/
```

Move existing modules with minimal behavioral changes.

All existing tests must remain green.

---

## **Phase 2: Simplify AppModule**

Replace entity-level root imports with bounded-context modules.

Target:

```
PlatformModule
IdentityModule
TestManagementModule
TestExecutionModule
IntelligenceModule
```

---

## **Phase 3: Convert large services into vertical slices**

Priority candidates:

1. `TestRunsService`  
2. `CucumberImportService`  
3. `AiChatService`  
4. AI chat tools/orchestration  
5. large test case workflows

Extract one use case at a time.

Avoid large-bang rewrites.

---

## **Phase 4: Establish context contracts**

Replace direct cross-context service usage with explicit contracts under `public/`.

---

## **Phase 5: Introduce ports around external systems**

Prioritize:

* GitHub  
* Bamboo  
* Jira  
* storage  
* LLM providers  
* embedding providers

---

## **Phase 6: Enforce boundaries**

Introduce static checks where useful.

Possible approaches include:

* ESLint restricted imports;  
* architecture tests;  
* dependency graph validation.

Example rule:

```
test-execution/**

may import:

test-execution/**
platform/**
test-management/public/**
identity/public/**

must not import:

test-management/features/**
test-management/adapters/**
identity/features/**
```

---

# **25\. Coding Agent Rules**

When modifying Testsaurus backend code, follow these rules.

### **When adding a new business operation**

Create a vertical slice:

```
<context>/features/<use-case>/
```

Do not add another method to a generic context-wide service.

---

### **When adding an external integration**

Implement it as an adapter owned by the bounded context using it.

Introduce a port when appropriate.

Do not create a new top-level NestJS module simply because a new SDK is introduced.

---

### **When sharing behavior between slices**

Start local to the slice.

Promote into `domain/` only after the concept is genuinely shared.

---

### **When one context needs another**

Use the target context's `public/` contract.

Never import its internal feature, entity, repository, or adapter.

---

### **When adding persistence**

Direct TypeORM repository usage is allowed for simple local persistence.

Do not create repository interfaces automatically.

---

### **When a slice becomes complex**

Add files inside the slice.

Do not change architectural style.

---

### **When encountering legacy code**

Prefer incremental migration.

Do not rewrite unrelated code merely to make it conform to the target architecture.

Any architecture refactor must preserve observable behavior unless the task explicitly requires a behavioral change.

---

# **26\. Decision Summary**

The Testsaurus backend architecture is:

> **A bounded-context Modular Monolith using uniform Vertical Slices for business operations and Hexagonal Architecture for context and external-system boundaries.**

In practical terms:

```
Bounded Context
    │
    ├── public/
    ├── domain/
    ├── features/
    │      └── vertical slices
    └── adapters/
           └── external infrastructure
```

The most important principles are:

1. Package by business capability.  
2. One business operation equals one vertical slice.  
3. Bounded contexts own their internals.  
4. Cross-context communication uses explicit public contracts.  
5. External systems live behind adapters.  
6. Ports exist where they provide value, not by ritual.  
7. NestJS modules compose the application but do not define its business architecture.  
8. Feature complexity changes the contents of a slice, not the architectural pattern.  
9. Avoid generic service classes that accumulate unrelated behavior.  
10. Prefer incremental migration over architectural rewrites.

The architecture should optimize for one practical outcome:

> An engineer or coding agent should be able to identify the bounded context and use case being changed, navigate directly to that slice, and make the change without understanding unrelated parts of the system.


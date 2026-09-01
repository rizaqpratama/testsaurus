-- Flyway V1 baseline: current Testsaurus schema (TypeORM history + boot-time DDL).
-- Generated from pg_dump --schema-only against a database after TypeORM migrations
-- plus embedding/knowledge/pgvector objects and LangGraph PostgresSaver tables.
-- Existing environments that already have this schema should run:
--   make backend-baseline
-- rather than re-applying V1.

--
-- PostgreSQL database dump
--


-- Dumped from database version 18.4 (Debian 18.4-1.pgdg13+1)
-- Dumped by pg_dump version 18.4 (Debian 18.4-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


--
-- Name: schedule_execution_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.schedule_execution_status_enum AS ENUM (
    'running',
    'completed',
    'failed'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_chat_context_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_chat_context_files (
    id integer NOT NULL,
    "sessionId" integer NOT NULL,
    "projectId" integer NOT NULL,
    "userId" integer NOT NULL,
    name character varying(255) NOT NULL,
    "mimeType" character varying(128) NOT NULL,
    scope character varying(32) DEFAULT 'session_temp'::character varying NOT NULL,
    "storedFileKey" text,
    "extractedText" text NOT NULL,
    "contentLength" integer DEFAULT 0 NOT NULL,
    "promotedKnowledgeDocumentId" integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_chat_context_files_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ai_chat_context_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ai_chat_context_files_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ai_chat_context_files_id_seq OWNED BY public.ai_chat_context_files.id;


--
-- Name: ai_chat_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_chat_feedback (
    id integer NOT NULL,
    "messageId" integer,
    rating character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "sessionId" integer NOT NULL,
    "projectId" integer NOT NULL,
    "userId" integer NOT NULL,
    payload jsonb,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_chat_feedback_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ai_chat_feedback_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ai_chat_feedback_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ai_chat_feedback_id_seq OWNED BY public.ai_chat_feedback.id;


--
-- Name: ai_chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_chat_messages (
    id integer NOT NULL,
    "sessionId" integer NOT NULL,
    role character varying NOT NULL,
    content text NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "promptVersion" character varying(20),
    "usedLlmModelCardId" integer,
    "usedLlmProvider" character varying(32),
    "usedLlmModelCardLabel" character varying(200),
    "references" jsonb,
    "knowledgeReferences" jsonb
);


--
-- Name: ai_chat_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ai_chat_messages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ai_chat_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ai_chat_messages_id_seq OWNED BY public.ai_chat_messages.id;


--
-- Name: ai_chat_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_chat_sessions (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    "userId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "selectedModelCardId" integer,
    "activeIntent" character varying(64),
    "lastStableIntent" character varying(64),
    "activeWorkflowRunId" integer,
    "pendingAction" jsonb,
    "intentHistory" jsonb,
    title character varying(200)
);


--
-- Name: ai_chat_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ai_chat_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ai_chat_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ai_chat_sessions_id_seq OWNED BY public.ai_chat_sessions.id;


--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    name character varying NOT NULL,
    "keyPrefix" character varying NOT NULL,
    "keyHash" text NOT NULL,
    scopes text DEFAULT '{}'::text NOT NULL,
    "projectIds" text,
    "expiresAt" timestamp without time zone,
    "lastUsedAt" timestamp without time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: api_keys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.api_keys_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: api_keys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.api_keys_id_seq OWNED BY public.api_keys.id;


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id integer NOT NULL,
    "userId" integer,
    action character varying NOT NULL,
    "entityType" character varying NOT NULL,
    "entityId" integer,
    changes jsonb,
    "ipAddress" character varying,
    "userAgent" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    "entityType" character varying NOT NULL,
    "entityId" integer NOT NULL,
    "projectId" integer NOT NULL,
    action character varying NOT NULL,
    "actorId" integer,
    "actorSub" character varying(512),
    diff jsonb DEFAULT '{}'::jsonb NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: checkpoint_blobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkpoint_blobs (
    thread_id text NOT NULL,
    checkpoint_ns text DEFAULT ''::text NOT NULL,
    channel text NOT NULL,
    version text NOT NULL,
    type text NOT NULL,
    blob bytea
);


--
-- Name: checkpoint_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkpoint_migrations (
    v integer NOT NULL
);


--
-- Name: checkpoint_writes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkpoint_writes (
    thread_id text NOT NULL,
    checkpoint_ns text DEFAULT ''::text NOT NULL,
    checkpoint_id text NOT NULL,
    task_id text NOT NULL,
    idx integer NOT NULL,
    channel text NOT NULL,
    type text,
    blob bytea NOT NULL
);


--
-- Name: checkpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkpoints (
    thread_id text NOT NULL,
    checkpoint_ns text DEFAULT ''::text NOT NULL,
    checkpoint_id text NOT NULL,
    parent_checkpoint_id text,
    type text,
    checkpoint jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: cucumber_migration_skip; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cucumber_migration_skip (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    "cucumberProjectId" character varying NOT NULL,
    "entityType" character varying NOT NULL,
    "entityId" character varying NOT NULL,
    reason text,
    "actorId" integer,
    "actorSub" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: cucumber_migration_skip_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cucumber_migration_skip_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cucumber_migration_skip_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cucumber_migration_skip_id_seq OWNED BY public.cucumber_migration_skip.id;


--
-- Name: folders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.folders (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    background text,
    "projectId" integer NOT NULL,
    "parentId" integer,
    "position" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "testSuiteId" integer NOT NULL
);


--
-- Name: folders_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.folders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: folders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.folders_id_seq OWNED BY public.folders.id;


--
-- Name: generation_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.generation_profiles (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    content text NOT NULL,
    "projectId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: generation_profiles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.generation_profiles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: generation_profiles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.generation_profiles_id_seq OWNED BY public.generation_profiles.id;


--
-- Name: knowledge_chunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.knowledge_chunks (
    id integer NOT NULL,
    document_id integer NOT NULL,
    chunk_index integer NOT NULL,
    content text NOT NULL,
    embedding public.vector(768)
);


--
-- Name: knowledge_chunks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.knowledge_chunks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: knowledge_chunks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.knowledge_chunks_id_seq OWNED BY public.knowledge_chunks.id;


--
-- Name: knowledge_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.knowledge_documents (
    id integer NOT NULL,
    "sourceUrl" text,
    "projectId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    description text,
    "sourceType" character varying(20) NOT NULL,
    "storedFileKey" text,
    "contentLength" integer DEFAULT 0 NOT NULL,
    "chunkCount" integer DEFAULT 0 NOT NULL,
    "indexedAt" timestamp with time zone
);


--
-- Name: knowledge_documents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.knowledge_documents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: knowledge_documents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.knowledge_documents_id_seq OWNED BY public.knowledge_documents.id;


--
-- Name: llm_model_cards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.llm_model_cards (
    id integer NOT NULL,
    kind character varying(20) NOT NULL,
    "ownerUserId" integer,
    "displayName" character varying NOT NULL,
    provider character varying(32) NOT NULL,
    model character varying NOT NULL,
    temperature double precision,
    "maxOutputTokens" integer,
    "encryptedSecret" text,
    enabled boolean DEFAULT true NOT NULL,
    "supportsChatTools" boolean DEFAULT true NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: llm_model_cards_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.llm_model_cards_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: llm_model_cards_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.llm_model_cards_id_seq OWNED BY public.llm_model_cards.id;


--
-- Name: llm_platform_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.llm_platform_settings (
    id integer DEFAULT 1 NOT NULL,
    "defaultSystemModelCardId" integer,
    CONSTRAINT "CHK_llm_platform_settings_singleton" CHECK ((id = 1))
);


--
-- Name: project_backups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_backups (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    trigger character varying(20) NOT NULL,
    status character varying(20) NOT NULL,
    filename character varying NOT NULL,
    "storageKey" text,
    "sizeBytes" integer,
    "checksumSha256" character varying(64),
    "startedAt" timestamp with time zone NOT NULL,
    "completedAt" timestamp with time zone,
    "errorSummary" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: project_backups_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.project_backups_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: project_backups_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.project_backups_id_seq OWNED BY public.project_backups.id;


--
-- Name: project_member_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_member_roles (
    "projectMemberId" integer NOT NULL,
    "roleId" integer NOT NULL
);


--
-- Name: project_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_members (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    "userId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: project_members_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.project_members_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: project_members_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.project_members_id_seq OWNED BY public.project_members.id;


--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    color character varying DEFAULT '#6366f1'::character varying NOT NULL,
    "tcPrefix" character varying(10),
    "nextRefNumber" integer DEFAULT 0 NOT NULL,
    slug character varying NOT NULL,
    "githubRepoOwner" character varying
);


--
-- Name: projects_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.projects_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: projects_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.projects_id_seq OWNED BY public.projects.id;


--
-- Name: prompt_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prompt_blocks (
    id integer NOT NULL,
    "versionId" integer NOT NULL,
    key character varying NOT NULL,
    content text NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "position" integer DEFAULT 0 NOT NULL
);


--
-- Name: prompt_blocks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.prompt_blocks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: prompt_blocks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.prompt_blocks_id_seq OWNED BY public.prompt_blocks.id;


--
-- Name: prompt_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prompt_versions (
    id integer NOT NULL,
    label character varying NOT NULL,
    "isActive" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: prompt_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.prompt_versions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: prompt_versions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.prompt_versions_id_seq OWNED BY public.prompt_versions.id;


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    scopes text DEFAULT '{}'::text NOT NULL,
    "isSystem" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.roles_id_seq OWNED BY public.roles.id;


--
-- Name: schedule_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedule_executions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "scheduleId" uuid NOT NULL,
    status public.schedule_execution_status_enum NOT NULL,
    "startedAt" timestamp with time zone NOT NULL,
    "finishedAt" timestamp with time zone,
    result jsonb,
    error text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedules (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying NOT NULL,
    "jobType" character varying NOT NULL,
    payload jsonb,
    "cronExpression" character varying NOT NULL,
    timezone character varying DEFAULT 'UTC'::character varying NOT NULL,
    "isEnabled" boolean DEFAULT true NOT NULL,
    "projectId" integer,
    "lastRunAt" timestamp with time zone,
    "nextRunAt" timestamp with time zone,
    "lastErrorAt" timestamp with time zone,
    "lastErrorMessage" text,
    "executionCount" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tags (
    id integer NOT NULL,
    name character varying NOT NULL,
    "projectId" integer NOT NULL,
    color character varying DEFAULT '#6b7280'::character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: tags_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tags_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tags_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tags_id_seq OWNED BY public.tags.id;


--
-- Name: test_case_embeddings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_case_embeddings (
    test_case_id integer NOT NULL,
    embedding public.vector(768) NOT NULL,
    embedded_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: test_case_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_case_metadata (
    id integer NOT NULL,
    "testCaseId" integer NOT NULL,
    key character varying NOT NULL,
    value text
);


--
-- Name: test_case_metadata_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_case_metadata_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_case_metadata_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_case_metadata_id_seq OWNED BY public.test_case_metadata.id;


--
-- Name: test_case_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_case_tags (
    "testCaseId" integer NOT NULL,
    "tagId" integer NOT NULL
);


--
-- Name: test_cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_cases (
    id integer NOT NULL,
    "refId" character varying,
    title character varying NOT NULL,
    content text,
    status character varying DEFAULT 'draft'::character varying NOT NULL,
    priority character varying DEFAULT 'medium'::character varying NOT NULL,
    "isEmbedded" boolean DEFAULT false NOT NULL,
    "folderId" integer,
    "projectId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "automationTestCoverage" character varying DEFAULT 'manual'::character varying NOT NULL,
    description text,
    sequence integer DEFAULT 0 NOT NULL,
    search_vector tsvector,
    fingerprint text,
    action_hashes text[] DEFAULT '{}'::text[]
);


--
-- Name: test_cases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_cases_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_cases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_cases_id_seq OWNED BY public.test_cases.id;


--
-- Name: test_run_archival_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_archival_policies (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "projectId" integer NOT NULL,
    "scheduleId" uuid NOT NULL,
    "statusMode" character varying(16),
    statuses text[] DEFAULT '{}'::text[] NOT NULL,
    "nameMode" character varying(16),
    "namePattern" text,
    "executionMode" character varying(16),
    "olderThanDays" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: test_run_artifacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_artifacts (
    id integer NOT NULL,
    "testRunItemId" integer NOT NULL,
    "mimeType" character varying NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "originalName" character varying NOT NULL,
    "storedName" character varying NOT NULL,
    size integer NOT NULL,
    "stepIndex" integer
);


--
-- Name: test_run_artifacts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_artifacts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_artifacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_artifacts_id_seq OWNED BY public.test_run_artifacts.id;


--
-- Name: test_run_bamboo_builds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_bamboo_builds (
    id integer NOT NULL,
    "testRunId" integer NOT NULL,
    "planKey" character varying NOT NULL,
    "buildNumber" character varying,
    "buildResultKey" character varying,
    "buildUrl" character varying,
    "queuedAt" timestamp without time zone,
    "triggeredByUserId" integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "testRunExecutionId" integer NOT NULL
);


--
-- Name: test_run_bamboo_builds_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_bamboo_builds_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_bamboo_builds_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_bamboo_builds_id_seq OWNED BY public.test_run_bamboo_builds.id;


--
-- Name: test_run_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_executions (
    id integer NOT NULL,
    "testRunId" integer NOT NULL,
    "executionIndex" integer NOT NULL,
    status character varying DEFAULT 'not_started'::character varying NOT NULL,
    trigger character varying DEFAULT 'manual'::character varying NOT NULL,
    branch character varying,
    commit character varying,
    "githubRunId" character varying,
    "githubWorkflowUrl" character varying,
    "githubCheckRunId" character varying,
    "githubActorUserId" integer,
    "createdByUserId" integer,
    "callbackReceivedAt" timestamp without time zone,
    "startedAt" timestamp without time zone,
    "finishedAt" timestamp without time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: test_run_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_executions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_executions_id_seq OWNED BY public.test_run_executions.id;


--
-- Name: test_run_ingests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_ingests (
    id integer NOT NULL,
    "idempotencyKey" character varying NOT NULL,
    "testRunId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "unmatchedTitles" jsonb,
    "testRunExecutionId" integer
);


--
-- Name: test_run_ingests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_ingests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_ingests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_ingests_id_seq OWNED BY public.test_run_ingests.id;


--
-- Name: test_run_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_items (
    id integer NOT NULL,
    "testRunId" integer NOT NULL,
    "testCaseId" integer NOT NULL,
    "executionStatus" character varying,
    "assignedTo" character varying,
    notes text,
    "stepStatuses" jsonb,
    "jiraTicketId" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "testRunSnapshotId" integer,
    "snapshotTitle" character varying,
    "snapshotSteps" jsonb,
    "snapshotTags" jsonb,
    "snapshotFolderId" integer,
    duration integer,
    "errorLog" text,
    "errorStack" text,
    "retryCount" integer DEFAULT 0 NOT NULL,
    attachments jsonb,
    "snapshotStepsList" jsonb,
    "outlineExecutionStatuses" jsonb,
    "jiraCommentId" character varying,
    "jiraPostedAt" timestamp without time zone,
    "testRunExecutionId" integer NOT NULL
);


--
-- Name: test_run_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_items_id_seq OWNED BY public.test_run_items.id;


--
-- Name: test_run_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run_snapshots (
    id integer NOT NULL,
    "testRunId" integer NOT NULL,
    "testCaseId" integer,
    "snapshotTitle" character varying NOT NULL,
    "snapshotSteps" jsonb,
    "snapshotTags" jsonb,
    "snapshotFolderId" integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "testRunExecutionId" integer NOT NULL
);


--
-- Name: test_run_snapshots_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_run_snapshots_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_run_snapshots_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_run_snapshots_id_seq OWNED BY public.test_run_snapshots.id;


--
-- Name: test_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_runs (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    status character varying DEFAULT 'not_started'::character varying NOT NULL,
    "projectId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "testSuiteId" integer,
    "executionMode" character varying DEFAULT 'manual'::character varying NOT NULL,
    scope character varying DEFAULT 'full'::character varying NOT NULL,
    "scopeFilter" jsonb,
    branch character varying,
    commit character varying,
    "githubRunId" character varying,
    "githubWorkflowUrl" character varying,
    "callbackReceivedAt" timestamp without time zone,
    "startedAt" timestamp without time zone,
    "finishedAt" timestamp without time zone,
    "githubCheckRunId" character varying,
    "testSuiteWorkflowId" integer,
    "testSuiteBambooPlanId" integer,
    "githubActorUserId" integer,
    "currentExecutionId" integer
);


--
-- Name: test_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_runs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_runs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_runs_id_seq OWNED BY public.test_runs.id;


--
-- Name: test_suite_bamboo_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_suite_bamboo_plans (
    id integer NOT NULL,
    "suiteId" integer NOT NULL,
    name character varying NOT NULL,
    "planKey" character varying NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: test_suite_bamboo_plans_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_suite_bamboo_plans_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_suite_bamboo_plans_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_suite_bamboo_plans_id_seq OWNED BY public.test_suite_bamboo_plans.id;


--
-- Name: test_suite_workflows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_suite_workflows (
    id integer NOT NULL,
    "suiteId" integer NOT NULL,
    name character varying NOT NULL,
    "workflowFile" character varying NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "githubRepoName" character varying,
    "defaultBranch" character varying DEFAULT 'main'::character varying
);


--
-- Name: test_suite_workflows_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_suite_workflows_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_suite_workflows_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_suite_workflows_id_seq OWNED BY public.test_suite_workflows.id;


--
-- Name: test_suites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_suites (
    id integer NOT NULL,
    name character varying NOT NULL,
    description text,
    "projectId" integer NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "bambooPlanUrl" character varying,
    "bambooBuildUrl" character varying,
    "bitbucketUrl" character varying
);


--
-- Name: test_suites_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.test_suites_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: test_suites_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.test_suites_id_seq OWNED BY public.test_suites.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    "auth0Sub" character varying NOT NULL,
    email character varying NOT NULL,
    name character varying NOT NULL,
    picture character varying,
    "isSuperAdmin" boolean DEFAULT false NOT NULL,
    "jiraToken" text,
    "confluenceToken" text,
    "confluenceBaseUrl" character varying,
    "confluenceEmail" character varying,
    "cucumberAccessToken" text,
    "cucumberClientId" character varying,
    "cucumberUid" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "bambooToken" text,
    "githubToken" text
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: ai_chat_context_files id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_context_files ALTER COLUMN id SET DEFAULT nextval('public.ai_chat_context_files_id_seq'::regclass);


--
-- Name: ai_chat_feedback id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_feedback ALTER COLUMN id SET DEFAULT nextval('public.ai_chat_feedback_id_seq'::regclass);


--
-- Name: ai_chat_messages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_messages ALTER COLUMN id SET DEFAULT nextval('public.ai_chat_messages_id_seq'::regclass);


--
-- Name: ai_chat_sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_sessions ALTER COLUMN id SET DEFAULT nextval('public.ai_chat_sessions_id_seq'::regclass);


--
-- Name: api_keys id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys ALTER COLUMN id SET DEFAULT nextval('public.api_keys_id_seq'::regclass);


--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: cucumber_migration_skip id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cucumber_migration_skip ALTER COLUMN id SET DEFAULT nextval('public.cucumber_migration_skip_id_seq'::regclass);


--
-- Name: folders id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folders ALTER COLUMN id SET DEFAULT nextval('public.folders_id_seq'::regclass);


--
-- Name: generation_profiles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generation_profiles ALTER COLUMN id SET DEFAULT nextval('public.generation_profiles_id_seq'::regclass);


--
-- Name: knowledge_chunks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_chunks ALTER COLUMN id SET DEFAULT nextval('public.knowledge_chunks_id_seq'::regclass);


--
-- Name: knowledge_documents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_documents ALTER COLUMN id SET DEFAULT nextval('public.knowledge_documents_id_seq'::regclass);


--
-- Name: llm_model_cards id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.llm_model_cards ALTER COLUMN id SET DEFAULT nextval('public.llm_model_cards_id_seq'::regclass);


--
-- Name: project_backups id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_backups ALTER COLUMN id SET DEFAULT nextval('public.project_backups_id_seq'::regclass);


--
-- Name: project_members id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_members ALTER COLUMN id SET DEFAULT nextval('public.project_members_id_seq'::regclass);


--
-- Name: projects id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects ALTER COLUMN id SET DEFAULT nextval('public.projects_id_seq'::regclass);


--
-- Name: prompt_blocks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prompt_blocks ALTER COLUMN id SET DEFAULT nextval('public.prompt_blocks_id_seq'::regclass);


--
-- Name: prompt_versions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prompt_versions ALTER COLUMN id SET DEFAULT nextval('public.prompt_versions_id_seq'::regclass);


--
-- Name: roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles ALTER COLUMN id SET DEFAULT nextval('public.roles_id_seq'::regclass);


--
-- Name: tags id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags ALTER COLUMN id SET DEFAULT nextval('public.tags_id_seq'::regclass);


--
-- Name: test_case_metadata id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_metadata ALTER COLUMN id SET DEFAULT nextval('public.test_case_metadata_id_seq'::regclass);


--
-- Name: test_cases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_cases ALTER COLUMN id SET DEFAULT nextval('public.test_cases_id_seq'::regclass);


--
-- Name: test_run_artifacts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_artifacts ALTER COLUMN id SET DEFAULT nextval('public.test_run_artifacts_id_seq'::regclass);


--
-- Name: test_run_bamboo_builds id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_bamboo_builds ALTER COLUMN id SET DEFAULT nextval('public.test_run_bamboo_builds_id_seq'::regclass);


--
-- Name: test_run_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_executions ALTER COLUMN id SET DEFAULT nextval('public.test_run_executions_id_seq'::regclass);


--
-- Name: test_run_ingests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_ingests ALTER COLUMN id SET DEFAULT nextval('public.test_run_ingests_id_seq'::regclass);


--
-- Name: test_run_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_items ALTER COLUMN id SET DEFAULT nextval('public.test_run_items_id_seq'::regclass);


--
-- Name: test_run_snapshots id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_snapshots ALTER COLUMN id SET DEFAULT nextval('public.test_run_snapshots_id_seq'::regclass);


--
-- Name: test_runs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs ALTER COLUMN id SET DEFAULT nextval('public.test_runs_id_seq'::regclass);


--
-- Name: test_suite_bamboo_plans id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_bamboo_plans ALTER COLUMN id SET DEFAULT nextval('public.test_suite_bamboo_plans_id_seq'::regclass);


--
-- Name: test_suite_workflows id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_workflows ALTER COLUMN id SET DEFAULT nextval('public.test_suite_workflows_id_seq'::regclass);


--
-- Name: test_suites id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suites ALTER COLUMN id SET DEFAULT nextval('public.test_suites_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: audit_logs PK_audit_logs_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT "PK_audit_logs_id" PRIMARY KEY (id);


--
-- Name: llm_model_cards PK_llm_model_cards; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.llm_model_cards
    ADD CONSTRAINT "PK_llm_model_cards" PRIMARY KEY (id);


--
-- Name: llm_platform_settings PK_llm_platform_settings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.llm_platform_settings
    ADD CONSTRAINT "PK_llm_platform_settings" PRIMARY KEY (id);


--
-- Name: project_backups PK_project_backups_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_backups
    ADD CONSTRAINT "PK_project_backups_id" PRIMARY KEY (id);


--
-- Name: schedule_executions PK_schedule_executions_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_executions
    ADD CONSTRAINT "PK_schedule_executions_id" PRIMARY KEY (id);


--
-- Name: schedules PK_schedules_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT "PK_schedules_id" PRIMARY KEY (id);


--
-- Name: test_case_tags PK_test_case_tags; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_tags
    ADD CONSTRAINT "PK_test_case_tags" PRIMARY KEY ("testCaseId", "tagId");


--
-- Name: test_run_archival_policies PK_test_run_archival_policies_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_archival_policies
    ADD CONSTRAINT "PK_test_run_archival_policies_id" PRIMARY KEY (id);


--
-- Name: test_run_bamboo_builds PK_test_run_bamboo_builds_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_bamboo_builds
    ADD CONSTRAINT "PK_test_run_bamboo_builds_id" PRIMARY KEY (id);


--
-- Name: test_run_executions PK_test_run_executions_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_executions
    ADD CONSTRAINT "PK_test_run_executions_id" PRIMARY KEY (id);


--
-- Name: test_run_ingests PK_test_run_ingests_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_ingests
    ADD CONSTRAINT "PK_test_run_ingests_id" PRIMARY KEY (id);


--
-- Name: test_suite_bamboo_plans PK_test_suite_bamboo_plans_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_bamboo_plans
    ADD CONSTRAINT "PK_test_suite_bamboo_plans_id" PRIMARY KEY (id);


--
-- Name: test_suite_workflows PK_test_suite_workflows_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_workflows
    ADD CONSTRAINT "PK_test_suite_workflows_id" PRIMARY KEY (id);


--
-- Name: test_suites PK_test_suites_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suites
    ADD CONSTRAINT "PK_test_suites_id" PRIMARY KEY (id);


--
-- Name: test_run_bamboo_builds UQ_test_run_bamboo_builds_testRunExecutionId; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_bamboo_builds
    ADD CONSTRAINT "UQ_test_run_bamboo_builds_testRunExecutionId" UNIQUE ("testRunExecutionId");


--
-- Name: test_run_ingests UQ_test_run_ingests_idempotency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_ingests
    ADD CONSTRAINT "UQ_test_run_ingests_idempotency_key" UNIQUE ("idempotencyKey");


--
-- Name: ai_chat_context_files ai_chat_context_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_context_files
    ADD CONSTRAINT ai_chat_context_files_pkey PRIMARY KEY (id);


--
-- Name: ai_chat_feedback ai_chat_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_feedback
    ADD CONSTRAINT ai_chat_feedback_pkey PRIMARY KEY (id);


--
-- Name: ai_chat_messages ai_chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_messages
    ADD CONSTRAINT ai_chat_messages_pkey PRIMARY KEY (id);


--
-- Name: ai_chat_sessions ai_chat_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_sessions
    ADD CONSTRAINT ai_chat_sessions_pkey PRIMARY KEY (id);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: checkpoint_blobs checkpoint_blobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkpoint_blobs
    ADD CONSTRAINT checkpoint_blobs_pkey PRIMARY KEY (thread_id, checkpoint_ns, channel, version);


--
-- Name: checkpoint_migrations checkpoint_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkpoint_migrations
    ADD CONSTRAINT checkpoint_migrations_pkey PRIMARY KEY (v);


--
-- Name: checkpoint_writes checkpoint_writes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkpoint_writes
    ADD CONSTRAINT checkpoint_writes_pkey PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx);


--
-- Name: checkpoints checkpoints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkpoints
    ADD CONSTRAINT checkpoints_pkey PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id);


--
-- Name: cucumber_migration_skip cucumber_migration_skip_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cucumber_migration_skip
    ADD CONSTRAINT cucumber_migration_skip_pkey PRIMARY KEY (id);


--
-- Name: folders folders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folders
    ADD CONSTRAINT folders_pkey PRIMARY KEY (id);


--
-- Name: generation_profiles generation_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generation_profiles
    ADD CONSTRAINT generation_profiles_pkey PRIMARY KEY (id);


--
-- Name: knowledge_chunks knowledge_chunks_document_id_chunk_index_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_chunks
    ADD CONSTRAINT knowledge_chunks_document_id_chunk_index_key UNIQUE (document_id, chunk_index);


--
-- Name: knowledge_chunks knowledge_chunks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_chunks
    ADD CONSTRAINT knowledge_chunks_pkey PRIMARY KEY (id);


--
-- Name: knowledge_documents knowledge_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_pkey PRIMARY KEY (id);


--
-- Name: project_member_roles project_member_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_member_roles
    ADD CONSTRAINT project_member_roles_pkey PRIMARY KEY ("projectMemberId", "roleId");


--
-- Name: project_members project_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_members
    ADD CONSTRAINT project_members_pkey PRIMARY KEY (id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: prompt_blocks prompt_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prompt_blocks
    ADD CONSTRAINT prompt_blocks_pkey PRIMARY KEY (id);


--
-- Name: prompt_versions prompt_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prompt_versions
    ADD CONSTRAINT prompt_versions_pkey PRIMARY KEY (id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: tags tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);


--
-- Name: test_case_embeddings test_case_embeddings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_embeddings
    ADD CONSTRAINT test_case_embeddings_pkey PRIMARY KEY (test_case_id);


--
-- Name: test_case_metadata test_case_metadata_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_metadata
    ADD CONSTRAINT test_case_metadata_pkey PRIMARY KEY (id);


--
-- Name: test_case_metadata test_case_metadata_testCaseId_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_metadata
    ADD CONSTRAINT "test_case_metadata_testCaseId_key_key" UNIQUE ("testCaseId", key);


--
-- Name: test_cases test_cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_cases
    ADD CONSTRAINT test_cases_pkey PRIMARY KEY (id);


--
-- Name: test_run_artifacts test_run_artifacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_artifacts
    ADD CONSTRAINT test_run_artifacts_pkey PRIMARY KEY (id);


--
-- Name: test_run_items test_run_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_items
    ADD CONSTRAINT test_run_items_pkey PRIMARY KEY (id);


--
-- Name: test_run_snapshots test_run_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_snapshots
    ADD CONSTRAINT test_run_snapshots_pkey PRIMARY KEY (id);


--
-- Name: test_runs test_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT test_runs_pkey PRIMARY KEY (id);


--
-- Name: users users_auth0Sub_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "users_auth0Sub_key" UNIQUE ("auth0Sub");


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: IDX_ai_chat_context_files_session_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_chat_context_files_session_user" ON public.ai_chat_context_files USING btree ("sessionId", "userId");


--
-- Name: IDX_ai_chat_feedback_messageId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_chat_feedback_messageId" ON public.ai_chat_feedback USING btree ("messageId");


--
-- Name: IDX_ai_chat_messages_sessionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_chat_messages_sessionId" ON public.ai_chat_messages USING btree ("sessionId");


--
-- Name: IDX_ai_chat_sessions_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_chat_sessions_projectId" ON public.ai_chat_sessions USING btree ("projectId");


--
-- Name: IDX_ai_chat_sessions_userId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_chat_sessions_userId" ON public.ai_chat_sessions USING btree ("userId");


--
-- Name: IDX_api_keys_userId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_api_keys_userId" ON public.api_keys USING btree ("userId");


--
-- Name: IDX_audit_log_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_log_entity" ON public.audit_log USING btree ("entityType", "entityId");


--
-- Name: IDX_audit_log_userId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_log_userId" ON public.audit_log USING btree ("userId");


--
-- Name: IDX_audit_logs_actorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_actorId" ON public.audit_logs USING btree ("actorId");


--
-- Name: IDX_audit_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_entity" ON public.audit_logs USING btree ("entityType", "entityId");


--
-- Name: IDX_audit_logs_projectId_createdAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_projectId_createdAt" ON public.audit_logs USING btree ("projectId", "createdAt");


--
-- Name: IDX_cucumber_migration_skip_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cucumber_migration_skip_projectId" ON public.cucumber_migration_skip USING btree ("projectId");


--
-- Name: IDX_folders_parentId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_folders_parentId" ON public.folders USING btree ("parentId");


--
-- Name: IDX_folders_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_folders_projectId" ON public.folders USING btree ("projectId");


--
-- Name: IDX_folders_testSuiteId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_folders_testSuiteId" ON public.folders USING btree ("testSuiteId");


--
-- Name: IDX_generation_profiles_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_generation_profiles_projectId" ON public.generation_profiles USING btree ("projectId");


--
-- Name: IDX_knowledge_documents_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_knowledge_documents_projectId" ON public.knowledge_documents USING btree ("projectId");


--
-- Name: IDX_llm_model_cards_kind_enabled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_llm_model_cards_kind_enabled" ON public.llm_model_cards USING btree (kind, enabled);


--
-- Name: IDX_llm_model_cards_ownerUserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_llm_model_cards_ownerUserId" ON public.llm_model_cards USING btree ("ownerUserId");


--
-- Name: IDX_project_backups_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_project_backups_projectId" ON public.project_backups USING btree ("projectId");


--
-- Name: IDX_project_backups_projectId_createdAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_project_backups_projectId_createdAt" ON public.project_backups USING btree ("projectId", "createdAt");


--
-- Name: IDX_project_backups_projectId_trigger_status_completedAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_project_backups_projectId_trigger_status_completedAt" ON public.project_backups USING btree ("projectId", trigger, status, "completedAt");


--
-- Name: IDX_project_members_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_project_members_projectId" ON public.project_members USING btree ("projectId");


--
-- Name: IDX_project_members_userId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_project_members_userId" ON public.project_members USING btree ("userId");


--
-- Name: IDX_prompt_blocks_versionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_prompt_blocks_versionId" ON public.prompt_blocks USING btree ("versionId");


--
-- Name: IDX_schedule_executions_scheduleId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_schedule_executions_scheduleId" ON public.schedule_executions USING btree ("scheduleId");


--
-- Name: IDX_schedule_executions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_schedule_executions_status" ON public.schedule_executions USING btree (status);


--
-- Name: IDX_schedules_isEnabled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_schedules_isEnabled" ON public.schedules USING btree ("isEnabled");


--
-- Name: IDX_schedules_jobType; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_schedules_jobType" ON public.schedules USING btree ("jobType");


--
-- Name: IDX_schedules_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_schedules_projectId" ON public.schedules USING btree ("projectId");


--
-- Name: IDX_tags_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_tags_name_trgm" ON public.tags USING gin (name public.gin_trgm_ops);


--
-- Name: IDX_tags_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_tags_projectId" ON public.tags USING btree ("projectId");


--
-- Name: IDX_test_case_metadata_testCaseId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_case_metadata_testCaseId" ON public.test_case_metadata USING btree ("testCaseId");


--
-- Name: IDX_test_case_tags_tagId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_case_tags_tagId" ON public.test_case_tags USING btree ("tagId");


--
-- Name: IDX_test_case_tags_testCaseId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_case_tags_testCaseId" ON public.test_case_tags USING btree ("testCaseId");


--
-- Name: IDX_test_cases_folderId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_cases_folderId" ON public.test_cases USING btree ("folderId");


--
-- Name: IDX_test_cases_folderId_sequence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_cases_folderId_sequence" ON public.test_cases USING btree ("folderId", sequence);


--
-- Name: IDX_test_cases_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_cases_projectId" ON public.test_cases USING btree ("projectId");


--
-- Name: IDX_test_cases_refId_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_cases_refId_trgm" ON public.test_cases USING gin ("refId" public.gin_trgm_ops);


--
-- Name: IDX_test_cases_title_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_cases_title_trgm" ON public.test_cases USING gin (title public.gin_trgm_ops);


--
-- Name: IDX_test_run_archival_policies_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_archival_policies_projectId" ON public.test_run_archival_policies USING btree ("projectId");


--
-- Name: IDX_test_run_archival_policies_scheduleId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_test_run_archival_policies_scheduleId" ON public.test_run_archival_policies USING btree ("scheduleId");


--
-- Name: IDX_test_run_artifacts_testRunItemId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_artifacts_testRunItemId" ON public.test_run_artifacts USING btree ("testRunItemId");


--
-- Name: IDX_test_run_executions_testRunId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_executions_testRunId" ON public.test_run_executions USING btree ("testRunId");


--
-- Name: IDX_test_run_executions_testRunId_executionIndex; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_test_run_executions_testRunId_executionIndex" ON public.test_run_executions USING btree ("testRunId", "executionIndex");


--
-- Name: IDX_test_run_ingests_testRunId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_ingests_testRunId" ON public.test_run_ingests USING btree ("testRunId");


--
-- Name: IDX_test_run_items_testCaseId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_items_testCaseId" ON public.test_run_items USING btree ("testCaseId");


--
-- Name: IDX_test_run_items_testRunExecutionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_items_testRunExecutionId" ON public.test_run_items USING btree ("testRunExecutionId");


--
-- Name: IDX_test_run_items_testRunId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_items_testRunId" ON public.test_run_items USING btree ("testRunId");


--
-- Name: IDX_test_run_items_testRunSnapshotId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_items_testRunSnapshotId" ON public.test_run_items USING btree ("testRunSnapshotId");


--
-- Name: IDX_test_run_snapshots_testRunExecutionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_snapshots_testRunExecutionId" ON public.test_run_snapshots USING btree ("testRunExecutionId");


--
-- Name: IDX_test_run_snapshots_testRunId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_snapshots_testRunId" ON public.test_run_snapshots USING btree ("testRunId");


--
-- Name: IDX_test_run_snapshots_testRunId_testCaseId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_snapshots_testRunId_testCaseId" ON public.test_run_snapshots USING btree ("testRunId", "testCaseId");


--
-- Name: IDX_test_runs_executionMode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_runs_executionMode" ON public.test_runs USING btree ("executionMode");


--
-- Name: IDX_test_runs_githubRunId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_runs_githubRunId" ON public.test_runs USING btree ("githubRunId");


--
-- Name: IDX_test_runs_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_runs_projectId" ON public.test_runs USING btree ("projectId");


--
-- Name: IDX_test_runs_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_runs_scope" ON public.test_runs USING btree (scope);


--
-- Name: IDX_test_runs_testSuiteId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_runs_testSuiteId" ON public.test_runs USING btree ("testSuiteId");


--
-- Name: IDX_test_suites_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_suites_projectId" ON public.test_suites USING btree ("projectId");


--
-- Name: UQ_projects_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_projects_slug" ON public.projects USING btree (slug);


--
-- Name: UQ_projects_tcPrefix; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_projects_tcPrefix" ON public.projects USING btree ("tcPrefix") WHERE ("tcPrefix" IS NOT NULL);


--
-- Name: idx_kc_embedding; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_kc_embedding ON public.knowledge_chunks USING hnsw (embedding public.vector_cosine_ops);


--
-- Name: idx_tce_embedding; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tce_embedding ON public.test_case_embeddings USING hnsw (embedding public.vector_cosine_ops);


--
-- Name: idx_test_cases_fingerprint; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_test_cases_fingerprint ON public.test_cases USING btree (fingerprint);


--
-- Name: idx_test_cases_search_vector; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_test_cases_search_vector ON public.test_cases USING gin (search_vector);


--
-- Name: ai_chat_context_files FK_ai_chat_context_files_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_context_files
    ADD CONSTRAINT "FK_ai_chat_context_files_session" FOREIGN KEY ("sessionId") REFERENCES public.ai_chat_sessions(id) ON DELETE CASCADE;


--
-- Name: ai_chat_messages FK_ai_chat_messages_usedLlmModelCardId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_messages
    ADD CONSTRAINT "FK_ai_chat_messages_usedLlmModelCardId" FOREIGN KEY ("usedLlmModelCardId") REFERENCES public.llm_model_cards(id) ON DELETE SET NULL;


--
-- Name: ai_chat_sessions FK_ai_chat_sessions_selectedModelCardId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_chat_sessions
    ADD CONSTRAINT "FK_ai_chat_sessions_selectedModelCardId" FOREIGN KEY ("selectedModelCardId") REFERENCES public.llm_model_cards(id) ON DELETE SET NULL;


--
-- Name: audit_logs FK_audit_logs_actorId_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT "FK_audit_logs_actorId_users_id" FOREIGN KEY ("actorId") REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: llm_model_cards FK_llm_model_cards_ownerUserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.llm_model_cards
    ADD CONSTRAINT "FK_llm_model_cards_ownerUserId" FOREIGN KEY ("ownerUserId") REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: llm_platform_settings FK_llm_platform_settings_defaultCard; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.llm_platform_settings
    ADD CONSTRAINT "FK_llm_platform_settings_defaultCard" FOREIGN KEY ("defaultSystemModelCardId") REFERENCES public.llm_model_cards(id) ON DELETE SET NULL;


--
-- Name: project_backups FK_project_backups_projectId_projects_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_backups
    ADD CONSTRAINT "FK_project_backups_projectId_projects_id" FOREIGN KEY ("projectId") REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: schedule_executions FK_schedule_executions_scheduleId_schedules_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_executions
    ADD CONSTRAINT "FK_schedule_executions_scheduleId_schedules_id" FOREIGN KEY ("scheduleId") REFERENCES public.schedules(id) ON DELETE CASCADE;


--
-- Name: test_case_tags FK_test_case_tags_tagId_tags_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_tags
    ADD CONSTRAINT "FK_test_case_tags_tagId_tags_id" FOREIGN KEY ("tagId") REFERENCES public.tags(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: test_case_tags FK_test_case_tags_testCaseId_test_cases_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_tags
    ADD CONSTRAINT "FK_test_case_tags_testCaseId_test_cases_id" FOREIGN KEY ("testCaseId") REFERENCES public.test_cases(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: test_run_archival_policies FK_test_run_archival_policies_scheduleId_schedules_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_archival_policies
    ADD CONSTRAINT "FK_test_run_archival_policies_scheduleId_schedules_id" FOREIGN KEY ("scheduleId") REFERENCES public.schedules(id) ON DELETE CASCADE;


--
-- Name: test_run_bamboo_builds FK_test_run_bamboo_builds_testRunExecutionId_executions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_bamboo_builds
    ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunExecutionId_executions_id" FOREIGN KEY ("testRunExecutionId") REFERENCES public.test_run_executions(id) ON DELETE CASCADE;


--
-- Name: test_run_bamboo_builds FK_test_run_bamboo_builds_testRunId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_bamboo_builds
    ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunId" FOREIGN KEY ("testRunId") REFERENCES public.test_runs(id) ON DELETE CASCADE;


--
-- Name: test_run_executions FK_test_run_executions_testRunId_test_runs_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_executions
    ADD CONSTRAINT "FK_test_run_executions_testRunId_test_runs_id" FOREIGN KEY ("testRunId") REFERENCES public.test_runs(id) ON DELETE CASCADE;


--
-- Name: test_run_ingests FK_test_run_ingests_testRunExecutionId_test_run_executions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_ingests
    ADD CONSTRAINT "FK_test_run_ingests_testRunExecutionId_test_run_executions_id" FOREIGN KEY ("testRunExecutionId") REFERENCES public.test_run_executions(id) ON DELETE SET NULL;


--
-- Name: test_run_ingests FK_test_run_ingests_test_run; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_ingests
    ADD CONSTRAINT "FK_test_run_ingests_test_run" FOREIGN KEY ("testRunId") REFERENCES public.test_runs(id) ON DELETE CASCADE;


--
-- Name: test_run_items FK_test_run_items_testRunExecutionId_test_run_executions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_items
    ADD CONSTRAINT "FK_test_run_items_testRunExecutionId_test_run_executions_id" FOREIGN KEY ("testRunExecutionId") REFERENCES public.test_run_executions(id) ON DELETE CASCADE;


--
-- Name: test_run_items FK_test_run_items_testRunSnapshotId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_items
    ADD CONSTRAINT "FK_test_run_items_testRunSnapshotId" FOREIGN KEY ("testRunSnapshotId") REFERENCES public.test_run_snapshots(id) ON DELETE SET NULL;


--
-- Name: test_run_snapshots FK_test_run_snapshots_testCaseId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_snapshots
    ADD CONSTRAINT "FK_test_run_snapshots_testCaseId" FOREIGN KEY ("testCaseId") REFERENCES public.test_cases(id) ON DELETE SET NULL;


--
-- Name: test_run_snapshots FK_test_run_snapshots_testRunExecutionId_test_run_executions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_snapshots
    ADD CONSTRAINT "FK_test_run_snapshots_testRunExecutionId_test_run_executions_id" FOREIGN KEY ("testRunExecutionId") REFERENCES public.test_run_executions(id) ON DELETE CASCADE;


--
-- Name: test_run_snapshots FK_test_run_snapshots_testRunId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run_snapshots
    ADD CONSTRAINT "FK_test_run_snapshots_testRunId" FOREIGN KEY ("testRunId") REFERENCES public.test_runs(id) ON DELETE CASCADE;


--
-- Name: test_runs FK_test_runs_currentExecutionId_test_run_executions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT "FK_test_runs_currentExecutionId_test_run_executions_id" FOREIGN KEY ("currentExecutionId") REFERENCES public.test_run_executions(id) ON DELETE SET NULL;


--
-- Name: test_runs FK_test_runs_testSuiteBambooPlanId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT "FK_test_runs_testSuiteBambooPlanId" FOREIGN KEY ("testSuiteBambooPlanId") REFERENCES public.test_suite_bamboo_plans(id) ON DELETE SET NULL;


--
-- Name: test_runs FK_test_runs_testSuiteId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT "FK_test_runs_testSuiteId" FOREIGN KEY ("testSuiteId") REFERENCES public.test_suites(id) ON DELETE SET NULL;


--
-- Name: test_runs FK_test_runs_testSuiteWorkflowId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_runs
    ADD CONSTRAINT "FK_test_runs_testSuiteWorkflowId" FOREIGN KEY ("testSuiteWorkflowId") REFERENCES public.test_suite_workflows(id) ON DELETE SET NULL;


--
-- Name: test_suite_bamboo_plans FK_test_suite_bamboo_plans_suiteId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_bamboo_plans
    ADD CONSTRAINT "FK_test_suite_bamboo_plans_suiteId" FOREIGN KEY ("suiteId") REFERENCES public.test_suites(id) ON DELETE CASCADE;


--
-- Name: test_suite_workflows FK_test_suite_workflows_suiteId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_suite_workflows
    ADD CONSTRAINT "FK_test_suite_workflows_suiteId" FOREIGN KEY ("suiteId") REFERENCES public.test_suites(id) ON DELETE CASCADE;


--
-- Name: knowledge_chunks knowledge_chunks_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_chunks
    ADD CONSTRAINT knowledge_chunks_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.knowledge_documents(id) ON DELETE CASCADE;


--
-- Name: test_case_embeddings test_case_embeddings_test_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_embeddings
    ADD CONSTRAINT test_case_embeddings_test_case_id_fkey FOREIGN KEY (test_case_id) REFERENCES public.test_cases(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



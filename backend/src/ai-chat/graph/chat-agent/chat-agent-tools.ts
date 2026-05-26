// Placeholder - will be populated with merged tools from chat-tools.ts + assistant-help-tools.ts in Phase 2
export const CHAT_AGENT_TOOLS = [
  'search_test_cases',
  'find_related_test_cases',
  'get_test_case',
  'reformat_test_case',
  'update_test_case',
  'delete_test_case',
  'search_knowledge',
  'check_coverage',
  'suggest_test_run_scenarios',
  'list_folders',
  'create_folder',
  'delete_folder',
  'list_generation_profiles',
  'fetch_jira_ticket',
  'check_jira_ticket_quality',
  'generate_test_cases',
  'refine_proposals',
  // Merged from assistant-help-tools.ts
  'get_workflow_catalog',
  'get_workflow_graph',
  'get_prompt_template_catalog',
  'get_project_summary',
  'get_current_page_context',
] as const;

export type ChatAgentToolName = typeof CHAT_AGENT_TOOLS[number];
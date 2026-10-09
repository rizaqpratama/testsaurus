export enum Scope {
  READ_TEST_CASES           = 'READ_TEST_CASES',
  WRITE_TEST_CASES          = 'WRITE_TEST_CASES',
  DELETE_TEST_CASES         = 'DELETE_TEST_CASES',

  READ_FOLDERS              = 'READ_FOLDERS',
  WRITE_FOLDERS             = 'WRITE_FOLDERS',
  DELETE_FOLDERS            = 'DELETE_FOLDERS',

  READ_TEST_RUNS            = 'READ_TEST_RUNS',
  WRITE_TEST_RUNS           = 'WRITE_TEST_RUNS',
  DELETE_TEST_RUNS          = 'DELETE_TEST_RUNS',
  EXECUTE_TEST_RUNS         = 'EXECUTE_TEST_RUNS',

  READ_TAGS                 = 'READ_TAGS',
  WRITE_TAGS                = 'WRITE_TAGS',
  DELETE_TAGS               = 'DELETE_TAGS',

  READ_EMBEDDED_SCENARIOS   = 'READ_EMBEDDED_SCENARIOS',
  WRITE_EMBEDDED_SCENARIOS  = 'WRITE_EMBEDDED_SCENARIOS',
  DELETE_EMBEDDED_SCENARIOS = 'DELETE_EMBEDDED_SCENARIOS',

  MANAGE_PROJECT_DASHBOARDS = 'MANAGE_PROJECT_DASHBOARDS',
  MANAGE_PROJECT_BACKUPS    = 'MANAGE_PROJECT_BACKUPS',
  RESTORE_PROJECT_BACKUPS   = 'RESTORE_PROJECT_BACKUPS',
  MANAGE_TEST_RUN_ARCHIVAL  = 'MANAGE_TEST_RUN_ARCHIVAL',

  READ_PRODUCT_KNOWLEDGE    = 'READ_PRODUCT_KNOWLEDGE',
  WRITE_PRODUCT_KNOWLEDGE   = 'WRITE_PRODUCT_KNOWLEDGE',
  DELETE_PRODUCT_KNOWLEDGE  = 'DELETE_PRODUCT_KNOWLEDGE',
}

export const ALL_SCOPES = Object.values(Scope);

export const SCOPE_GROUPS: Array<{ label: string; scopes: Scope[] }> = [
  { label: 'Project Dashboards', scopes: [Scope.MANAGE_PROJECT_DASHBOARDS] },
  {
    label: 'Test Cases',
    scopes: [Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES, Scope.DELETE_TEST_CASES],
  },
  {
    label: 'Folders',
    scopes: [Scope.READ_FOLDERS, Scope.WRITE_FOLDERS, Scope.DELETE_FOLDERS],
  },
  {
    label: 'Test Runs',
    scopes: [Scope.READ_TEST_RUNS, Scope.WRITE_TEST_RUNS, Scope.DELETE_TEST_RUNS, Scope.EXECUTE_TEST_RUNS],
  },
  {
    label: 'Tags',
    scopes: [Scope.READ_TAGS, Scope.WRITE_TAGS, Scope.DELETE_TAGS],
  },
  {
    label: 'Embedded Scenarios',
    scopes: [Scope.READ_EMBEDDED_SCENARIOS, Scope.WRITE_EMBEDDED_SCENARIOS, Scope.DELETE_EMBEDDED_SCENARIOS],
  },
  {
    label: 'Project Backups',
    scopes: [Scope.MANAGE_PROJECT_BACKUPS, Scope.RESTORE_PROJECT_BACKUPS],
  },
  {
    label: 'Test Run Archival',
    scopes: [Scope.MANAGE_TEST_RUN_ARCHIVAL],
  },
  {
    label: 'Product Knowledge',
    scopes: [Scope.READ_PRODUCT_KNOWLEDGE, Scope.WRITE_PRODUCT_KNOWLEDGE, Scope.DELETE_PRODUCT_KNOWLEDGE],
  },
];

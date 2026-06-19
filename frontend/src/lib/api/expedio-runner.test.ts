import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchBambooProjects,
  fetchBuildKeys,
  fetchPlanDetails,
  fetchAllTestCases,
  fetchJobTestCases,
  EXPEDIO_API_CONFIG,
  QAX_API_CONFIG,
} from './expedio-runner';

describe('expedio-runner', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchBambooProjects', () => {
    it('calls QAX endpoint and returns array', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { id: 1, name: 'Project 1', is_valid: true, metabase_url: null, sprint_name: null, sprint_id: null, jira_board_id: null, jira_filter: null },
        ],
      });

      const result = await fetchBambooProjects();
      expect(mockFetch).toHaveBeenCalledWith(
        `${QAX_API_CONFIG.BASE_URL}${QAX_API_CONFIG.ENDPOINTS.BAMBOO_PROJECTS()}`,
      );
      expect(result).toEqual([
        { id: 1, name: 'Project 1', is_valid: true, metabase_url: null, sprint_name: null, sprint_id: null, jira_board_id: null, jira_filter: null },
      ]);
    });

    it('throws on non-array response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ notAnArray: true }),
      });

      await expect(fetchBambooProjects()).rejects.toThrow('Invalid data format');
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 503,
      });

      await expect(fetchBambooProjects()).rejects.toThrow('Failed to fetch bamboo projects: 503');
    });
  });

  describe('fetchBuildKeys', () => {
    it('returns data array from EXPEDIO', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: ['key1', 'key2'] }),
      });

      const result = await fetchBuildKeys();
      expect(mockFetch).toHaveBeenCalledWith(
        `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.ALL_BUILD_KEYS()}`,
      );
      expect(result).toEqual(['key1', 'key2']);
    });

    it('throws on missing data field', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ noData: true }),
      });

      await expect(fetchBuildKeys()).rejects.toThrow('Invalid data format');
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      await expect(fetchBuildKeys()).rejects.toThrow('Failed to fetch build keys: 500');
    });
  });

  describe('fetchPlanDetails', () => {
    it('returns plan details', async () => {
      const plan = {
        bamboo_plan_key: 'PROJ-PLAN',
        bamboo_plan_name: 'Plan',
        created_at: 1234567890,
        cucumber_project_id: 1,
        latest_build_number: 42,
      };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => plan,
      });

      const result = await fetchPlanDetails('PROJ-PLAN');
      expect(mockFetch).toHaveBeenCalledWith(
        `${QAX_API_CONFIG.BASE_URL}${QAX_API_CONFIG.ENDPOINTS.BAMBOO_PLAN_DETAILS('PROJ-PLAN')}`,
      );
      expect(result).toEqual(plan);
    });

    it('returns null on error', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));
      const result = await fetchPlanDetails('PROJ-PLAN');
      expect(result).toBeNull();
    });

    it('returns null on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const result = await fetchPlanDetails('MISSING');
      expect(result).toBeNull();
    });
  });

  describe('fetchAllTestCases', () => {
    it('returns flattened data array', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [[{ id: 1 }], [{ id: 2 }]] }),
      });

      const result = await fetchAllTestCases('PLAN-1');
      expect(mockFetch).toHaveBeenCalledWith(
        `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.ALL_TEST_CASES('PLAN-1')}`,
      );
      expect(result).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it('throws on missing data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ noData: true }),
      });

      await expect(fetchAllTestCases('PLAN-1')).rejects.toThrow('Invalid data format');
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      await expect(fetchAllTestCases('PLAN-1')).rejects.toThrow('Failed to fetch test cases: 500');
    });
  });

  describe('fetchJobTestCases', () => {
    it('returns flattened data array', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [[{ id: 1 }], [{ id: 2 }]] }),
      });

      const result = await fetchJobTestCases('BUILD-1', 'phase1', 'queue1', 'job1');
      expect(mockFetch).toHaveBeenCalledWith(
        `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.TEST_CASES('BUILD-1', 'phase1', 'queue1', 'job1')}`,
      );
      expect(result).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it('throws on missing data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ noData: true }),
      });

      await expect(fetchJobTestCases('B', 'P', 'Q', 'J')).rejects.toThrow('Invalid data format');
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      await expect(fetchJobTestCases('B', 'P', 'Q', 'J')).rejects.toThrow('Failed to fetch job test cases: 500');
    });
  });
});

import { describe, it, expect } from 'vitest';
import { parsePagination, createPaginatedResponse } from '../utils/pagination.js';

describe('Pagination Utilities', () => {
  describe('parsePagination', () => {
    it('should use defaults when no params provided', () => {
      const result = parsePagination({});
      expect(result.page).toBe(1);
      expect(result.limit).toBe(50);
      expect(result.offset).toBe(0);
    });

    it('should parse valid page and limit', () => {
      const result = parsePagination({ page: '3', limit: '25' });
      expect(result.page).toBe(3);
      expect(result.limit).toBe(25);
      expect(result.offset).toBe(50); // (3-1) * 25
    });

    it('should enforce minimum page of 1', () => {
      const result = parsePagination({ page: '0' });
      expect(result.page).toBe(1);

      const result2 = parsePagination({ page: '-5' });
      expect(result2.page).toBe(1);
    });

    it('should handle zero and negative limits', () => {
      // Zero is falsy, so it defaults to 50
      const result = parsePagination({ limit: '0' });
      expect(result.limit).toBe(50);

      // Negative is enforced to minimum of 1 via Math.max
      const result2 = parsePagination({ limit: '-10' });
      expect(result2.limit).toBe(1);
    });

    it('should accept limit of 1', () => {
      const result = parsePagination({ limit: '1' });
      expect(result.limit).toBe(1);
    });

    it('should enforce maximum limit of 200', () => {
      const result = parsePagination({ limit: '500' });
      expect(result.limit).toBe(200);

      const result2 = parsePagination({ limit: '1000' });
      expect(result2.limit).toBe(200);
    });

    it('should handle invalid strings gracefully', () => {
      const result = parsePagination({ page: 'abc', limit: 'xyz' });
      expect(result.page).toBe(1);
      expect(result.limit).toBe(50);
    });

    it('should calculate correct offset', () => {
      expect(parsePagination({ page: '1', limit: '10' }).offset).toBe(0);
      expect(parsePagination({ page: '2', limit: '10' }).offset).toBe(10);
      expect(parsePagination({ page: '5', limit: '20' }).offset).toBe(80);
    });
  });

  describe('createPaginatedResponse', () => {
    it('should create correct pagination metadata', () => {
      const data = [{ id: 1 }, { id: 2 }];
      const result = createPaginatedResponse(data, 100, 1, 10);

      expect(result.data).toEqual(data);
      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(10);
      expect(result.pagination.total).toBe(100);
      expect(result.pagination.totalPages).toBe(10);
      expect(result.pagination.hasNext).toBe(true);
      expect(result.pagination.hasPrev).toBe(false);
    });

    it('should handle last page correctly', () => {
      const result = createPaginatedResponse([], 100, 10, 10);

      expect(result.pagination.hasNext).toBe(false);
      expect(result.pagination.hasPrev).toBe(true);
    });

    it('should handle middle pages', () => {
      const result = createPaginatedResponse([], 100, 5, 10);

      expect(result.pagination.hasNext).toBe(true);
      expect(result.pagination.hasPrev).toBe(true);
    });

    it('should handle single page result', () => {
      const result = createPaginatedResponse([{ id: 1 }], 1, 1, 10);

      expect(result.pagination.totalPages).toBe(1);
      expect(result.pagination.hasNext).toBe(false);
      expect(result.pagination.hasPrev).toBe(false);
    });

    it('should handle empty results', () => {
      const result = createPaginatedResponse([], 0, 1, 10);

      expect(result.data).toEqual([]);
      expect(result.pagination.total).toBe(0);
      expect(result.pagination.totalPages).toBe(0);
      expect(result.pagination.hasNext).toBe(false);
      expect(result.pagination.hasPrev).toBe(false);
    });

    it('should calculate totalPages correctly with remainder', () => {
      const result = createPaginatedResponse([], 25, 1, 10);
      expect(result.pagination.totalPages).toBe(3); // ceil(25/10) = 3
    });
  });
});

export type TaxonomyListQuery = {
  q?: string;
  status?: 'active' | 'inactive';
  page?: string;
  pageSize?: string;
};

const MAX_PAGE_SIZE = 50;

export function listPage(query: TaxonomyListQuery): { page: number; pageSize: number; search: string } {
  return {
    page: Math.max(1, Number(query.page ?? 1)),
    pageSize: Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize ?? 20))),
    search: query.q?.trim() ?? '',
  };
}

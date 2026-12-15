import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import {
  DocumentUploadInputSchema,
  DocumentUploadResultSchema,
  HealthResponseSchema,
  type DocumentUploadInput,
  type DocumentUploadResult,
  type HealthStatus,
} from '@services/ai/schemas';
import { redactPiiAndCredentials } from '@services/ai/securityGuardrails';
import { getCredentials } from '@services/storage/secureCredentials';

export interface AurxDocumentRecord {
  readonly id: string;
  readonly filename: string;
  readonly status?: string;
  readonly createdAt?: string;
  readonly organizationId?: string;
  readonly projectId?: string;
}

export interface AurxDocumentsListResponse {
  readonly documents: readonly AurxDocumentRecord[];
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

const dynamicAurxBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const credentials = await getCredentials();
  const state = api.getState() as { readonly auth?: { readonly baseUrl?: string | null } } | undefined;
  const rawBaseUrl = credentials.baseUrl ?? state?.auth?.baseUrl ?? null;

  if (!rawBaseUrl || rawBaseUrl.trim().length === 0) {
    return {
      error: {
        status: 'CUSTOM_ERROR',
        error: 'aurx.ai Base URL is not configured.',
      },
    };
  }

  const baseQuery = fetchBaseQuery({
    baseUrl: normalizeBaseUrl(rawBaseUrl),
    prepareHeaders: (headers) => {
      if (credentials.authToken && credentials.authToken.trim().length > 0) {
        const token = credentials.authToken.trim();
        headers.set('X-Aurx-Auth-Token', token);
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (credentials.orgId && credentials.orgId.trim().length > 0) {
        headers.set('X-Aurx-Org-Id', credentials.orgId.trim());
      }
      return headers;
    },
  });

  return baseQuery(args, api, extraOptions);
};

export const aurxApi = createApi({
  reducerPath: 'aurxApi',
  baseQuery: dynamicAurxBaseQuery,
  tagTypes: ['Health', 'Documents'],
  endpoints: (builder) => ({
    checkHealth: builder.query<HealthStatus, void>({
      query: () => ({
        url: '/api/v1/health',
        method: 'GET',
      }),
      transformResponse: (response: unknown): HealthStatus =>
        HealthResponseSchema.parse(response),
      providesTags: ['Health'],
    }),
    listDocuments: builder.query<readonly AurxDocumentRecord[], void>({
      query: () => ({
        url: '/api/v1/documents',
        method: 'GET',
      }),
      transformResponse: (
        response: AurxDocumentRecord[] | AurxDocumentsListResponse,
      ): readonly AurxDocumentRecord[] => {
        if (Array.isArray(response)) {
          return response;
        }
        return Array.isArray(response.documents) ? response.documents : [];
      },
      providesTags: ['Documents'],
    }),
    uploadDocument: builder.mutation<DocumentUploadResult, DocumentUploadInput>({
      query: (doc) => {
        const validated = DocumentUploadInputSchema.parse({
          ...doc,
          content: redactPiiAndCredentials(doc.content),
        });
        return {
          url: '/api/v1/documents',
          method: 'POST',
          body: validated,
        };
      },
      transformResponse: (response: unknown): DocumentUploadResult =>
        DocumentUploadResultSchema.parse(response),
      invalidatesTags: ['Documents', 'Health'],
    }),
    deleteDocument: builder.mutation<void, string>({
      query: (documentId) => ({
        url: `/api/v1/documents/${encodeURIComponent(documentId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Documents', 'Health'],
    }),
  }),
});

export const {
  useCheckHealthQuery,
  useLazyCheckHealthQuery,
  useListDocumentsQuery,
  useUploadDocumentMutation,
  useDeleteDocumentMutation,
} = aurxApi;

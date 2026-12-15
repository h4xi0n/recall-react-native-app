import { createApi, type BaseQueryFn } from '@reduxjs/toolkit/query/react';
import { DEFAULT_AURX_TIMEOUT_MS } from '@services/ai/aurxAiAdapter';
import {
  AurxDocumentListSchema,
  DocumentUploadResultSchema,
  HealthResponseSchema,
  type AurxDocumentItem,
  type DocumentUploadInput,
  type DocumentUploadResult,
  type HealthStatus,
} from '@services/ai/schemas';
import { redactPiiAndCredentials } from '@services/ai/securityGuardrails';
import { getCredentials } from '@services/storage/secureCredentials';

export interface AurxBaseQueryArgs {
  readonly url: string;
  readonly method?: 'GET' | 'POST' | 'DELETE';
  readonly body?: unknown;
}

export interface AurxBaseQueryError {
  readonly status: number | 'CUSTOM_ERROR';
  readonly error: string;
}

const aurxBaseQuery: BaseQueryFn<
  AurxBaseQueryArgs,
  unknown,
  AurxBaseQueryError
> = async ({ url, method = 'GET', body }) => {
  const creds = await getCredentials();
  const baseUrl = creds.baseUrl?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return {
      error: {
        status: 'CUSTOM_ERROR',
        error: 'aurx.ai Base URL is not configured.',
      },
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, DEFAULT_AURX_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (creds.authToken) {
      headers['X-Aurx-Auth-Token'] = creds.authToken;
      headers.Authorization = `Bearer ${creds.authToken}`;
    }
    if (creds.orgId) {
      headers['X-Aurx-Org-Id'] = creds.orgId;
    }

    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        error: {
          status: response.status,
          error: `aurx.ai request failed (${response.status})`,
        },
      };
    }

    if (response.status === 204) {
      return { data: undefined };
    }

    const data: unknown = await response.json();
    return { data };
  } catch (err) {
    return {
      error: {
        status: 'CUSTOM_ERROR',
        error: err instanceof Error ? err.message : 'Network request failed',
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * RTK Query API slice for `aurx.ai` health, document listing, upload (with pre-flight PII/credential
 * redaction), and deletion. Reads credentials from `expo-secure-store` and enforces `DEFAULT_AURX_TIMEOUT_MS`.
 */
export const aurxApi = createApi({
  reducerPath: 'aurxApi',
  baseQuery: aurxBaseQuery,
  tagTypes: ['Health', 'Documents'],
  endpoints: (builder) => ({
    checkHealth: builder.query<HealthStatus, void>({
      query: () => ({ url: '/api/v1/health', method: 'GET' }),
      transformResponse: (raw: unknown) => HealthResponseSchema.parse(raw),
      providesTags: ['Health'],
    }),
    listDocuments: builder.query<
      readonly AurxDocumentItem[],
      { projectId?: string } | void
    >({
      query: (params) => {
        const queryStr = params?.projectId
          ? `?projectId=${encodeURIComponent(params.projectId)}`
          : '';
        return { url: `/api/v1/documents${queryStr}`, method: 'GET' };
      },
      transformResponse: (raw: unknown) => AurxDocumentListSchema.parse(raw),
      providesTags: ['Documents'],
    }),
    uploadDocument: builder.mutation<DocumentUploadResult, DocumentUploadInput>({
      query: (doc) => ({
        url: '/api/v1/documents',
        method: 'POST',
        body: {
          ...doc,
          content: redactPiiAndCredentials(doc.content).redacted,
        },
      }),
      transformResponse: (raw: unknown) => DocumentUploadResultSchema.parse(raw),
      invalidatesTags: ['Documents'],
    }),
    deleteDocument: builder.mutation<void, string>({
      query: (documentId) => ({
        url: `/api/v1/documents/${encodeURIComponent(documentId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Documents'],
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

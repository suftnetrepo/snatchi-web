export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  errorMessage?: string;
  status?: number;
  totalCount?: number;
  summary?: any;
}

const defaultHeaders = {
  "Content-Type": "application/json",
};

const FALLBACK_ERROR_MESSAGES: Record<number, string> = {
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "The requested resource could not be found.",
  409: "This request conflicts with existing data.",
  422: "The submitted data could not be processed.",
};

const readErrorMessage = async (response: Response): Promise<string> => {
  const fallback =
    FALLBACK_ERROR_MESSAGES[response.status] ||
    `Request failed: ${response.statusText || response.status}`;
  try {
    const body = await response.json();
    if (typeof body?.error === "string" && body.error) return body.error;
    if (typeof body?.message === "string" && body.message) return body.message;
    return fallback;
  } catch {
    return fallback;
  }
};

// Raw same-origin request for callers that need the Response itself (downloads, custom status handling).
// Keeps the same credential and caching defaults as zat.
export const apiFetch = (input: string, init: RequestInit = {}): Promise<Response> =>
  fetch(input, { credentials: "same-origin", cache: "no-store", ...init });

// Single-attempt request: 401/403 and other failures are returned, never retried.
// Same-origin only; the API is served from the same Next.js app as the pages.
export const zat = async <T = any>(
  url: string,
  body?: any,
  method?: string,
  queryParams?: Record<string, any> | null
): Promise<ApiResponse<T>> => {
  try {
    const headers: Record<string, string> = { ...defaultHeaders };

    if (body instanceof FormData) {
      delete headers["Content-Type"];
    }

    const requestOptions: RequestInit = {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
    };

    if (queryParams && (method === "GET" || method === "DELETE" || method === "PUT")) {
      const params = new URLSearchParams(queryParams as Record<string, string>);
      url += `?${params.toString()}`;
    }

    if (body) {
      requestOptions.body = body instanceof FormData ? body : JSON.stringify(body);
    }

    const response = await fetch(url, requestOptions);

    if ([400, 401, 403, 404, 409, 422].includes(response.status)) {
      return {
        success: false,
        status: response.status,
        errorMessage: await readErrorMessage(response),
      };
    }

    if (!response.ok) {
      return { success: false, status: response.status, errorMessage: `Network response was not ok: ${response.statusText}` };
    }

    const json = await response.json();
    const results = method === "DELETE" ? true : json;

    return {
      success: true,
      data: results?.data || results,
      totalCount: results?.totalCount,
      summary: results?.summary,
    };
  } catch (error) {
    return {
      success: false,
      status: 500,
      errorMessage: "Unable to reach the server. Please check your connection and try again.",
    };
  }
};

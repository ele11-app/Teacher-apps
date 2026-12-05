// Stand-ins for the AppDeploy server helpers, so the lesson plan request
// handlers (handlers.ts) run inside the app itself instead of on a server.

export interface RouterContext {
    body: unknown;
}

export interface RouterResponse {
    statusCode: number;
    body: unknown;
}

export function json(data: unknown, statusCode = 200): RouterResponse {
    return { statusCode, body: data };
}

export function error(message: string, statusCode = 500): RouterResponse {
    return { statusCode, body: { error: message } };
}

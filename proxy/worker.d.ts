/* Types for tests only; the Worker itself is plain JavaScript so it can be pasted into Cloudflare. */
declare const worker: { fetch(request: Request, env: Record<string, unknown>): Promise<Response> };
export default worker;

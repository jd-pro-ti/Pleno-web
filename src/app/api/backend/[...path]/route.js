const API_BASE_URL = process.env.TASK_API_URL || "http://localhost:3000";

export const dynamic = "force-dynamic";

async function proxy(request, context) {
  const { path } = await context.params;
  const target = `${API_BASE_URL.replace(/\/$/, "")}/${path.join("/")}${new URL(request.url).search}`;
  const headers = new Headers();
  const authorization = request.headers.get("authorization");
  const contentType = request.headers.get("content-type");
  if (authorization) headers.set("authorization", authorization);
  if (contentType) headers.set("content-type", contentType);
  const init = { method: request.method, headers, cache: "no-store" };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = await request.arrayBuffer();
  try {
    const response = await fetch(target, init);
    return new Response(await response.arrayBuffer(), { status: response.status, headers: { "content-type": response.headers.get("content-type") || "application/json" } });
  } catch {
    return Response.json({ message: "No se pudo conectar con la API en localhost:3000." }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;

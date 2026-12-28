import { handleApi } from "./_shared.mjs";

export default async (request, context) => {
  try {
    const response = await handleApi(request);
    if (response) return response;
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    });
  }
};

export const config = {
  path: ["/api/*", "/download"],
};

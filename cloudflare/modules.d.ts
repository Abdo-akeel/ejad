declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}
// ناتج opennextjs-cloudflare build
declare module "*/.open-next/worker.js" {
  const site: { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };
  export default site;
}

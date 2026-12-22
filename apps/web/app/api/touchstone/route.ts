import { createTouchstoneRoutes } from "../../../src/server/safeguards/touchstone";

export const runtime = "nodejs";

const routes = createTouchstoneRoutes();
export const GET = routes.GET;
export const POST = routes.POST;

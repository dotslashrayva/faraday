import { treaty } from "@elysia/eden";
import type { App } from "../app/api/[[...route]]/route";

export const client = treaty<App>("localhost:3000").api;

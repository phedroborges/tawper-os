import { expect } from "vitest";
import { isolateEnv } from "./isolate-env";

// Roda antes dos imports de cada arquivo de teste.
isolateEnv(process.env, expect.getState().testPath);

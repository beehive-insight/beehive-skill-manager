#!/usr/bin/env node
import process from "node:process";

import { createProgram } from "./program.js";

createProgram()
    .parseAsync(process.argv)
    .catch((e: unknown) => {
        process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
        process.exit(1);
    });

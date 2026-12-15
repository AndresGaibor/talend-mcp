import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeCsvReaderAdapter } from "../../src/modules/datasets/adapters/node-csv-reader.adapter";

describe("lector CSV de datasets", () => {
  test("detecta la coma aunque | tenga significado especial en regex", async () => {
    const folder = mkdtempSync(join(tmpdir(), "talend-mcp-csv-"));
    try {
      const path = join(folder, "sample.csv");
      writeFileSync(path, ["id,name", "1,Ana", "2,Luis", ""].join("\n"));
      const result = await new NodeCsvReaderAdapter().readCsvFile(path, folder);

      expect(result?.delimiter).toBe(",");
      expect(result?.rowCount).toBe(2);
      expect(result?.columns.map((column) => column.name)).toEqual(["id", "name"]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
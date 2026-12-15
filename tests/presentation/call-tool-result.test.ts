import { describe, expect, test } from "bun:test";
import { toCallToolResult } from "../../src/presentation/server/call-tool-result";

describe("resultado de tool para el protocolo MCP", () => {
  test("envuelve el envelope y lo publica como structuredContent", () => {
    const envelope = { ok: true, source: "talend_jobs_list", confidence: "high", data: { total: 0 } };
    const result = toCallToolResult(envelope);
    expect(result.structuredContent).toEqual(envelope);
    expect(result.isError).toBeUndefined();
  });

  test("marca isError cuando el envelope trae ok:false", () => {
    const envelope = { ok: false, error: { code: "NOT_FOUND", message: "no existe" } };
    const result = toCallToolResult(envelope);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual(envelope);
  });

  test("envuelve structuredContent crudo dentro del envelope de Talend", () => {
    const result = toCallToolResult({
      content: [{ type: "text", text: "hola" }],
      structuredContent: { exists: true },
      isError: false,
    }, "talend_can_read_project");
    expect(result.structuredContent).toEqual({
      ok: true,
      source: "talend_can_read_project",
      confidence: "medium",
      data: { exists: true },
    });
  });

  test("serializa texto plano como respuesta estructurada", () => {
    const result = toCallToolResult("texto", "talend_example");
    expect(result).toEqual({
      content: [{ type: "text", text: "texto" }],
      structuredContent: {
        ok: true,
        source: "talend_example",
        confidence: "low",
        data: "texto",
      },
    });
  });
});

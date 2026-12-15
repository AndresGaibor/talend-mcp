/**
 * Normaliza la salida de un handler al formato de resultado MCP.
 *
 * Los handlers antiguos mezclan envelopes TalendResult con payload MCP crudo;
 * ambos se publican bajo el mismo contrato de respuesta.
 *
 * Vive en su propio modulo para que quien solo necesita esta funcion (las
 * pruebas, por ejemplo) no cargue el servidor ni el registro completo de tools.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isEnvelope(value: unknown): value is Record<string, unknown> & { ok: boolean } {
  return isRecord(value) && typeof value.ok === "boolean";
}

export function toCallToolResult(result: unknown, source = "unknown"): Record<string, unknown> {
  if (isRecord(result) && Array.isArray(result.content)) {
    const structuredContent = result.structuredContent;
    if (isEnvelope(structuredContent)) {
      return { ...result, ...(structuredContent.ok === false ? { isError: true } : {}) };
    }

    const failed = result.isError === true;
    const message = result.content
      .filter((item): item is { type: "text"; text: string } =>
        isRecord(item) && item.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n") || "Tool reported an error.";
    return {
      ...result,
      structuredContent: failed
        ? { ok: false, source, confidence: "none", errors: [{ code: "TOOL_ERROR", message }] }
        : {
            ok: true,
            source,
            confidence: "medium",
            ...(structuredContent === undefined ? {} : { data: structuredContent }),
          },
    };
  }

  const text = typeof result === "string" ? result : JSON.stringify(result) ?? "undefined";
  const structuredContent = isEnvelope(result)
    ? result
    : { ok: true, source, confidence: "low", data: result };
  const payload: Record<string, unknown> = {
    content: [{ type: "text", text }],
    structuredContent,
  };

  if (structuredContent.ok === false) payload.isError = true;

  return payload;
}

import { describe, expect, test } from "bun:test";
import type { TalendStudioBridgeClient } from "../../src/talend/studio/bridge-client";
import { JobInspectorService } from "../../src/talend/studio/job-inspector.service";

describe("JobInspectorService", () => {
  test("rellena vacios del detalle con el modelo activo y respeta posX/posY", async () => {
    const model = {
      job: { getLabel: "JOB_MCP_DETAILS_TEST", getName: "JOB_MCP_DETAILS_TEST" },
      components: [
        { uniqueName: "tFixedFlowInput_2", componentName: "tFixedFlowInput", label: "Fuente", posX: 160, posY: 160 },
        { uniqueName: "tLogRow_2", componentName: "tLogRow", label: "Log", posX: 400, posY: 160 },
      ],
      connections: [
        { source: "tFixedFlowInput_2", target: "tLogRow_2", name: "row1", type: "FLOW_MAIN", connectorName: "FLOW" },
      ],
    };
    const details = {
      components: [
        { id: "", uniqueName: "tFixedFlowInput_2", componentName: "", label: "", x: 0, y: 0, posX: 160, posY: 160 },
        { id: "", uniqueName: "tLogRow_2", componentName: "", label: "", x: 0, y: 0, posX: 400, posY: 160 },
      ],
      connections: [
        { from: "", to: "", connectorType: "", source: "tFixedFlowInput_2", target: "tLogRow_2", name: "row1", type: "FLOW_MAIN" },
      ],
    };
    const bridge = {
      activeJobModel: async () => ({ ok: true, source: "studio-bridge", confidence: "high", endpoint: "/talend/active-job/model", data: model }),
      activeJobDetails: async () => ({ ok: true, source: "studio-bridge", confidence: "high", endpoint: "/talend/active-job/details", data: details }),
    } as unknown as TalendStudioBridgeClient;

    const result = await new JobInspectorService(bridge).getActiveJobDetails();

    expect(result).toMatchObject({
      jobName: "JOB_MCP_DETAILS_TEST",
      uniqueName: "JOB_MCP_DETAILS_TEST",
      components: [
        { id: "tFixedFlowInput_2", uniqueName: "tFixedFlowInput_2", componentName: "tFixedFlowInput", label: "Fuente", x: 160, y: 160 },
        { id: "tLogRow_2", uniqueName: "tLogRow_2", componentName: "tLogRow", label: "Log", x: 400, y: 160 },
      ],
      connections: [{ from: "tFixedFlowInput_2", to: "tLogRow_2", connectorType: "FLOW_MAIN" }],
    });
  });
});

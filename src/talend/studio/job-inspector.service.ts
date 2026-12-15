import { loadBridge } from "./tools-base";
import type { TalendStudioBridgeClient } from "../studio/bridge-client";

export interface ActiveJobComponent {
  id: string;
  uniqueName: string;
  label: string;
  componentName: string;
  x: number;
  y: number;
  parameters: Record<string, unknown>;
  schema?: Record<string, unknown>;
  connectors?: Record<string, unknown>;
}

export interface ActiveJobConnection {
  from: string;
  to: string;
  connectorType: string;
}

export interface ActiveJobDetails {
  jobName: string;
  uniqueName: string;
  components: ActiveJobComponent[];
  connections: ActiveJobConnection[];
}

export interface ComponentDetails {
  id: string;
  label: string;
  componentName: string;
  uniqueName: string;
  x: number;
  y: number;
  parameters: Record<string, unknown>;
  schema?: Record<string, unknown>;
  schemas?: Record<string, unknown>;
  connectors?: Record<string, unknown>;
  incomingConnections?: ActiveJobConnection[];
  outgoingConnections?: ActiveJobConnection[];
  raw?: Record<string, unknown>;
}

function firstText(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string" && value.trim().length > 0);
}

function firstNumber(...values: unknown[]): number | undefined {
  return values.find((value): value is number => typeof value === "number" && Number.isFinite(value));
}

export class JobInspectorService {
  private bridge: TalendStudioBridgeClient | null = null;

  constructor(bridge: TalendStudioBridgeClient | null = null) {
    this.bridge = bridge;
  }

  private async getBridge(): Promise<TalendStudioBridgeClient> {
    if (!this.bridge) {
      this.bridge = await loadBridge();
    }
    return this.bridge;
  }

  async getActiveJobDetails(): Promise<ActiveJobDetails> {
    const bridge = await this.getBridge();
    const jobResult = await bridge.activeJobModel();

    if (!jobResult.ok || !jobResult.data?.job) {
      throw new Error("No se pudo obtener el job activo");
    }

    const model = jobResult.data as Record<string, unknown>;
    const jobModel = (model.job as Record<string, unknown> | undefined) ?? {};
    const modelComponents = Array.isArray(model.components) ? model.components as Record<string, unknown>[] : [];
    const modelConnections = Array.isArray(model.connections) ? model.connections as Record<string, unknown>[] : [];
    const jobUniqueName = firstText(jobModel.uniqueName, jobModel.label, jobModel.getName, jobModel.getLabel) ?? "";

    const componentsResult = await bridge.activeJobDetails();
    const components: ActiveJobComponent[] = [];
    const connections: ActiveJobConnection[] = [];
    const detailData = componentsResult.ok && componentsResult.data && typeof componentsResult.data === "object"
      ? componentsResult.data as Record<string, unknown>
      : {};
    const detailComponents = Array.isArray(detailData.components) ? detailData.components as Record<string, unknown>[] : [];
    const detailConnections = Array.isArray(detailData.connections) ? detailData.connections as Record<string, unknown>[] : [];
    const componentsToMap = detailComponents.length > 0 ? detailComponents : modelComponents;
    const connectionsToMap = detailConnections.length > 0 ? detailConnections : modelConnections;

    for (const [index, comp] of componentsToMap.entries()) {
      const uniqueName = firstText(comp.uniqueName, comp.id);
      const modelComp = modelComponents.find((candidate) =>
        firstText(candidate.uniqueName, candidate.id) === uniqueName) ?? modelComponents[index] ?? {};
      components.push({
        id: firstText(comp.id, comp.uniqueName, modelComp.id, modelComp.uniqueName) ?? "",
        uniqueName: firstText(comp.uniqueName, comp.id, modelComp.uniqueName, modelComp.id) ?? "",
        label: firstText(comp.label, modelComp.label) ?? "",
        componentName: firstText(comp.componentName, modelComp.componentName) ?? "",
        x: firstNumber(comp.posX, modelComp.posX, comp.x, modelComp.x) ?? 0,
        y: firstNumber(comp.posY, modelComp.posY, comp.y, modelComp.y) ?? 0,
        parameters: (comp.parameters as Record<string, unknown>) ?? {},
        schema: comp.schema as Record<string, unknown>,
        connectors: comp.connectors as Record<string, unknown>,
      });
    }

    for (const [index, conn] of connectionsToMap.entries()) {
      const modelConn = modelConnections.find((candidate) =>
        firstText(candidate.name) !== undefined && firstText(candidate.name) === firstText(conn.name)) ?? modelConnections[index] ?? {};
      connections.push({
        from: firstText(conn.from, conn.source, modelConn.from, modelConn.source) ?? "",
        to: firstText(conn.to, conn.target, modelConn.to, modelConn.target) ?? "",
        connectorType: firstText(conn.connectorType, conn.type, conn.connectorName, modelConn.connectorType, modelConn.type, modelConn.connectorName) ?? "",
      });
    }

    return {
      jobName: firstText(jobModel.label, jobModel.getLabel, jobModel.getName) ?? "",
      uniqueName: jobUniqueName,
      components,
      connections,
    };
  }

  async getComponentDetails(uniqueName: string, includeRaw = false): Promise<ComponentDetails> {
    const bridge = await this.getBridge();
    const result = await bridge.activeComponentDetails(uniqueName, includeRaw);

    if (!result.ok || !result.data?.component) {
      throw new Error(`No se pudieron obtener detalles del componente: ${uniqueName}`);
    }

    const comp = result.data.component as Record<string, unknown>;

    return {
      id: (comp.id as string) ?? "",
      label: (comp.label as string) ?? "",
      componentName: (comp.componentName as string) ?? "",
      uniqueName: (comp.uniqueName as string) ?? uniqueName,
      x: (comp.x as number) ?? 0,
      y: (comp.y as number) ?? 0,
      parameters: (comp.parameters as Record<string, unknown>) ?? {},
      schema: comp.schema as Record<string, unknown>,
      schemas: comp.schemas as Record<string, unknown>,
      connectors: comp.connectors as Record<string, unknown>,
      incomingConnections: comp.incomingConnections as ActiveJobConnection[],
      outgoingConnections: comp.outgoingConnections as ActiveJobConnection[],
      raw: includeRaw ? (comp.raw as Record<string, unknown>) : undefined,
    };
  }

  async getComponentParameters(uniqueName: string): Promise<Record<string, unknown>> {
    const details = await this.getComponentDetails(uniqueName);
    return details.parameters;
  }

  async getComponentSchemas(uniqueName: string): Promise<Record<string, unknown> | undefined> {
    const details = await this.getComponentDetails(uniqueName);
    return details.schema ?? details.schemas;
  }

  async getComponentConnections(uniqueName: string): Promise<{
    incoming: ActiveJobConnection[];
    outgoing: ActiveJobConnection[];
  }> {
    const details = await this.getComponentDetails(uniqueName);
    return {
      incoming: details.incomingConnections ?? [],
      outgoing: details.outgoingConnections ?? [],
    };
  }
}

let inspectorInstance: JobInspectorService | null = null;

export function getJobInspector(): JobInspectorService {
  if (!inspectorInstance) {
    inspectorInstance = new JobInspectorService();
  }
  return inspectorInstance;
}

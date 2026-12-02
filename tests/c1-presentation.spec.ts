import { C1Presentation, C1BaseConfiguratorDefaultData } from "../src/index";
import { formatParameter, regressorValue } from "aethon-arion-pipeline";

describe("C1Presentation", () => {
    const leaves = (node: any, prefix = ""): string[] =>
        Object.entries(node).flatMap(([key, value]) =>
            value !== null && typeof value === "object" && !Array.isArray(value) ? leaves(value, `${prefix}${key}.`) : [`${prefix}${key}`]
        );

    it("labels every configurator parameter once", () => {
        const ids = C1Presentation.parameters.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of [...leaves(C1BaseConfiguratorDefaultData), "repulsiveFraction"]) expect(ids).toContain(id);
        for (const p of C1Presentation.parameters) expect(p.label.length).toBeGreaterThan(0);
    });

    it("formats C1 values for people", () => {
        const byId = (id: string) => C1Presentation.parameters.find((p) => p.id === id);
        expect(formatParameter(0.0000197818, byId("gains.incentive"))).toBe("1.98e-5 per s");
        expect(formatParameter("top-down", byId("graph"))).toBe("Top-down tree");
        expect(formatParameter(0.85, byId("actionStateProbability"))).toBe("85%");
        expect(formatParameter(false, byId("board.controlStep"))).toBe("off");
    });
});

describe("C1 performance ceiling and regression variables", () => {
    it("gives revenue's ceiling: agents x unit price x ticks of 8-hour days", () => {
        const data = { reporting: { unitPrice: 1, unitPayroll: 1 } };
        expect(C1Presentation.performanceCeiling!({ data, agentCount: 21, days: 100, clockTickSeconds: 300 })).toBe(201600);
        expect(C1Presentation.performanceCeiling!({ data: { reporting: { unitPrice: 2 } }, agentCount: 4, days: 100, clockTickSeconds: 300 })).toBe(76800);
        expect(C1Presentation.performanceCeiling!({ data, agentCount: 0, days: 100, clockTickSeconds: 300 })).toBeNull();
    });

    it("derives agents and the judgment to incentive ratio, and reads the rest from the parameters", () => {
        const data = { spans: 4, layers: 3, gains: { influence: 3.8e-5, judgment: 4.743e-5, incentive: 1.3066e-5 }, graph: "top-down" };
        const value = (id: string) => regressorValue(C1Presentation.regressors!.find((r) => r.id === id)!, data, 21);
        expect(value("agents")).toBe(21);
        expect(value("judgmentIncentiveRatio")).toBeCloseTo(3.63, 2);
        expect(value("spans")).toBe(4);
        expect(value("graph")).toBe("top-down");
        // the default model leaves out the variables that duplicate others
        expect(C1Presentation.regressors!.filter((r) => r.defaultInModel === false).map((r) => r.id)).toEqual(["agents", "gains.judgment"]);
        // every parameter variable is a C1 parameter with a presentation
        for (const r of C1Presentation.regressors!) {
            if (r.value) continue;
            expect(C1Presentation.parameters.some((p) => p.id === r.id)).toBe(true);
        }
    });
});

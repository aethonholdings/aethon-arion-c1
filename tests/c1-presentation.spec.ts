import { C1Presentation, C1BaseConfiguratorDefaultData } from "../src/index";
import { formatParameter } from "aethon-arion-pipeline";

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

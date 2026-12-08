import { experimentTypeFor, experimentTypesFor, ratioKey } from "aethon-arion-pipeline";
import { C1 } from "../src/constants/c1.model.constants";
import { C1_MAX_AGENTS, c1AgentCount, c1StudyBaseConfig } from "../src/classes/experiments/c1-experiment-types";

const model: any = C1;

describe("C1 experiment types", () => {
    it("registers the model-neutral types and C1's own", () => {
        const ids = experimentTypesFor(model).map((t) => t.id);
        expect(ids).toEqual(["gradient-ascent", "fixed-draws", "paired", "grid", "c1-structure-sweep", "c1-frontier", "c1-threshold", "c1-influence"]);
    });

    it("estimates agents, run time and storage from spans and layers", () => {
        expect(model.estimateAgentCount({ spans: 4, layers: 3 })).toBe(21);
        expect(model.estimateAgentCount({ spans: 1, layers: 5 })).toBe(5);
        expect(model.estimateAgentCount({})).toBeNull();
        expect(model.estimateRunSeconds(40)).toBeCloseTo(2.3, 6);
        expect(model.estimateOrgConfigBytes(10)).toBe(2800);
        expect(model.maxAgents).toBe(C1_MAX_AGENTS);
        expect(c1AgentCount(5, 4)).toBe(156);
    });

    it("E1: deep and wide families per influence variant, judgment set from the ratio, duplicate structures once", () => {
        const type = experimentTypeFor(model, "c1-frontier");
        const params = type.defaults(model);
        const expansion = type.expand(model, params);
        // 4 ratios x (6 deep + 5 wide - 1 shared span 2 x 3 layers) x 3 variants
        expect(expansion.items.length).toBe(4 * 10 * 3);
        const first = expansion.items[0];
        expect(first.cell).toEqual({
            spans: 2,
            "gains.incentive": 2e-5,
            "gains.influence": 4e-5,
            influenceNormalisation: "edge",
            layers: 2,
            [ratioKey("gains.judgment", "gains.incentive")]: 0.3
        });
        const config: any = (first.simSet.optimiserParams as any).config;
        expect(config.gains.judgment).toBeCloseTo(6e-6, 15);
        expect(config.spans).toBe(2);
        expect(config.board.controlStep).toBe(false);
        expect(first.simSet.optimiserName).toBe("PairedExperimentOptimiser");
        expect((first.simSet.optimiserParams as any).intervention).toBe("board.controlStep");
        const none = expansion.items.filter((i) => (i.cell as any)["gains.influence"] === 0);
        expect(none.length).toBe(40);
        expect(first.simSet.description).toContain("Deep (span 2) · Influence per edge");
    });

    it("E1 preview passes the optimiser's and the configurator's checks and estimates its cost", () => {
        const type = experimentTypeFor(model, "c1-frontier");
        const params: any = { ...type.defaults(model), ratios: [1], deep: { spans: 2, layers: [2, 3] }, wide: { layers: 3, spans: [3] }, variants: ["edge", "none"] };
        const preview = type.preview(model, params);
        expect(preview.problems).toEqual([]);
        expect(preview.items.length).toBe(6);
        expect(preview.items.map((i) => i.agents)).toEqual([3, 7, 13, 3, 7, 13]);
        expect(preview.estimate.runs).toBe(6 * 2 * 50 * 10);
        expect(preview.estimate.cpuSeconds).toBeGreaterThan(0);
    });

    it("E1 leaves out structures above the agent cap", () => {
        const type = experimentTypeFor(model, "c1-frontier");
        const expansion = type.expand(model, { ...type.defaults(model), ratios: [1], variants: ["edge"], deep: { spans: 2, layers: [7, 8] }, wide: { layers: 3, spans: [2] } });
        expect(expansion.items.map((i) => (i.cell as any).layers)).toEqual([7, 3]);
        expect(expansion.notes[0]).toContain("255 agents");
    });

    it("E2: incentive levels x ratios per structure", () => {
        const type = experimentTypeFor(model, "c1-threshold");
        const expansion = type.expand(model, type.defaults(model));
        expect(expansion.items.length).toBe(10 * 3 * 2);
        const top = expansion.items.find((i) => (i.cell as any)["gains.incentive"] === 1e-4 && (i.cell as any)[ratioKey("gains.judgment", "gains.incentive")] === 4) as any;
        expect(top.simSet.optimiserParams.config.gains.judgment).toBeCloseTo(4e-4, 15);
    });

    it("E3: block A gain x normalisation x graph x ratio, block B repulsion x matrix, all generating", () => {
        const type = experimentTypeFor(model, "c1-influence");
        const params = type.defaults(model);
        const preview = type.preview(model, params);
        expect(preview.items.length).toBe(2 * (2 * 4 * 2 * 2) + 2 * (3 * 2));
        expect(preview.problems).toEqual([]);
        const repelling = preview.items.filter((i) => (i.cell as any).repulsiveFraction === 0.5);
        expect(repelling.length).toBe(4);
    });

    it("reports invalid levels and configurations the configurator rejects", () => {
        const type = experimentTypeFor(model, "c1-influence");
        const bad = type.preview(model, { ...type.defaults(model), influences: [-1] });
        expect(bad.problems).toEqual(["Influence gains: zero or more"]);
        // an influence gain far above the stability limit cannot generate
        const unstable = type.preview(model, { ...type.defaults(model), influences: [1], repulsion: null, structures: [{ spans: 4, layers: 3 }], ratios: [1], graphs: ["teams"], normalisations: ["edge"] });
        expect(unstable.problems.join(" ")).toContain("influence step factor");
    });

    it("structure sweep: one gradient ascent per spans x layers, named as before", () => {
        const type = experimentTypeFor(model, "c1-structure-sweep");
        const template: any = {
            modelName: "C1",
            description: "",
            optimiserName: "C1GradientAscentOptimiser",
            simConfigParams: { days: 100, randomStreamType: "random" },
            optimiserParams: { init: { type: "random" }, parameterSpace: [{ id: "spans", domain: { type: "discrete", default: 3, optimise: false } }] }
        };
        const expansion = type.expand(model, { template, spans: { min: 2, max: 3 }, layers: { min: 2, max: 3 }, prefix: "" });
        expect(expansion.items.map((i) => i.simSet.description)).toEqual(["Span 2 · Layers 2", "Span 2 · Layers 3", "Span 3 · Layers 2", "Span 3 · Layers 3"]);
        expect(type.paramProblems(model, { template, spans: { min: 3, max: 2 }, layers: { min: 1, max: 1 } }).length).toBe(1);
    });

    it("study base: top-down, purposeful influence and incentive, random judgment", () => {
        const base = c1StudyBaseConfig();
        expect(base.graph).toBe("top-down");
        expect(base.matrixInit).toEqual({ influence: "purposeful", judgment: "random", incentive: "purposeful" });
    });
});

import { lastValueFrom } from "rxjs";
import {
    ConvergenceTestDTO,
    DomainTypes,
    GradientAscentParameters,
    Logger,
    ObjectHash,
    RandomStreamFactory,
    SimConfigDTO,
    SimSetDTO,
    States
} from "aethon-arion-pipeline";
import {
    C1,
    C1ConfiguratorNames,
    C1ModelVersion,
    C1ReportingVariablesIndex,
    KPIFactoryIndex
} from "../src/constants/c1.model.constants";
import { c1DefaultConfiguratorParamData } from "../src/constants/c1.defaults.constants";
import { C1Organisation } from "../src/classes/core/c1-organisation.class";

const AGENT_METRICS = ["actionShare", "stuckShare", "dispersionAtSwitch", "dispersionDayAfter", "dispersionEnd", "idleDepth", "returnedShare", "returnTime"];

const optimiser: any = C1.getDefaultOptimiser();
const simSet = { id: 1, simConfigParams: {} } as unknown as SimSetDTO;
const iterations = { learningRate: 0.01, tolerance: 0.0001, max: 10 };
const completed = (state: any, perf: (dp: any) => number): ConvergenceTestDTO[] =>
    state.optimiserData.dataPoints.map(
        (dp: any, i: number) =>
            ({
                id: i,
                state: States.COMPLETED,
                avgPerformance: perf(dp),
                configuratorParams: dp.data.inputs,
                converged: true
            }) as unknown as ConvergenceTestDTO
    );

describe("C1 optimiser fixes", () => {
    it("moves a discrete parameter whose capped step would round to zero", () => {
        const parameters: GradientAscentParameters = {
            init: { type: "defined", config: { ...c1DefaultConfiguratorParamData(), spans: 2 } },
            parameterSpace: [
                { id: "spans", domain: { type: DomainTypes.DISCRETE, optimise: true, min: 1, max: 5, derivativeStepSize: 1 } }
            ],
            iterations
        };
        const state = optimiser.initialise(parameters, simSet);
        const updated = optimiser.update(parameters, state, completed(state, (dp) => (dp.id === "x" ? 100 : 101)));
        const next = optimiser.step(parameters, updated, []);
        expect(next.optimiserData.dataPoints.find((dp: any) => dp.id === "x").data.inputs.data.spans).toBe(3);
    });

    it("treats a zero-width numerical domain as fixed instead of producing NaN", () => {
        const parameters: GradientAscentParameters = {
            init: { type: "defined", config: { ...c1DefaultConfiguratorParamData(), actionStateProbability: 0.8 } },
            parameterSpace: [
                {
                    id: "actionStateProbability",
                    domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 0.8, max: 0.8, derivativeStepSize: 0.1 }
                }
            ],
            iterations
        };
        const state = optimiser.initialise(parameters, simSet);
        expect(state.optimiserData.dataPoints.length).toBe(1);
        const updated = optimiser.update(parameters, state, completed(state, () => 100));
        expect(Number.isNaN(updated.optimiserData.moduloDel)).toBe(false);
    });

    it("fills fields missing from a sparse parameter space with defaults on random init", () => {
        const parameters: GradientAscentParameters = {
            init: { type: "random" },
            parameterSpace: [
                { id: "spans", domain: { type: DomainTypes.DISCRETE, optimise: true, min: 1, max: 3, derivativeStepSize: 1 } }
            ],
            iterations
        };
        const state = optimiser.initialise(parameters, simSet);
        const x = state.optimiserData.dataPoints.find((dp: any) => dp.id === "x").data.inputs;
        expect(x.data.board.controlStep).toBe(false);
        expect(x.data.matrixInit).toBeDefined();
        expect(() => C1.getConfigurator(C1ConfiguratorNames.BASE).generate(x)).not.toThrow();
        expect(x.modelVersion).toBe(C1ModelVersion);
    });

    it("rejects invalid parameter spaces", () => {
        const bad = (parameterSpace: any[]) => ({ init: { type: "random" }, parameterSpace, iterations }) as any;
        expect(() =>
            optimiser.initialise(
                bad([{ id: "spans", domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 1, max: 3, derivativeStepSize: 1 } }]),
                simSet
            )
        ).toThrow();
        expect(() =>
            optimiser.initialise(
                bad([{ id: "spans", domain: { type: DomainTypes.DISCRETE, optimise: true, min: 0, max: 3, derivativeStepSize: 1 } }]),
                simSet
            )
        ).toThrow();
        expect(() =>
            optimiser.initialise(
                bad([{ id: "gains.judgment", domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 1, max: 0, derivativeStepSize: 0.1 } }]),
                simSet
            )
        ).toThrow();
    });

    it("includes the model version in the configurator params hash", () => {
        const data = c1DefaultConfiguratorParamData();
        const hash = C1.hashConfiguratorParams(C1ConfiguratorNames.BASE, data);
        expect(hash).toBe(C1.hashConfiguratorParams(C1ConfiguratorNames.BASE, JSON.parse(JSON.stringify(data))));
        expect(hash).not.toBe(
            new ObjectHash({ modelName: "C1", modelVersion: "1", configuratorName: C1ConfiguratorNames.BASE, data }).toString()
        );
        expect(C1.version).toBe(C1ModelVersion);
    });
});

describe("C1 board and KPI fixes", () => {
    const simConfig = (controlStep: boolean): SimConfigDTO => {
        const params = C1.getConfigurator(C1ConfiguratorNames.BASE).getDefaultParams();
        params.data = { ...params.data, spans: 2, layers: 2, board: { controlStep } };
        const orgConfig = C1.getConfigurator(C1ConfiguratorNames.BASE).generate(params, 1);
        return { id: 1, days: 1, randomStreamType: "random", runCount: 0, orgConfig } as unknown as SimConfigDTO;
    };

    it("targets revenue only over the ticks after the control step", async () => {
        const result = await lastValueFrom(C1.run$(simConfig(true), RandomStreamFactory.seeded(11, 1), new Logger(), "test"));
        const ticks = (1 * 8 * 3600) / 300;
        const headcount = result.reporting[C1ReportingVariablesIndex.HEADCOUNT];
        expect(result.board[C1ReportingVariablesIndex.REVENUE]).toBe(headcount * (ticks - Math.ceil(ticks / 2)));
        expect((result as any).clockTick).toBe(ticks);
    });

    it("reports plant plan versus actual and a payroll build that adds up", async () => {
        const sc = simConfig(false);
        const result = await lastValueFrom(C1.run$(sc, RandomStreamFactory.seeded(11, 1), new Logger(), "test"));
        const kpi: any = C1.getKPIFactory(KPIFactoryIndex.PLAN_VS_ACTUALS).generate({ ...result, simConfig: sc } as any);
        const lines = (name: string) => kpi.data.proFormas.find((p: any) => p.name === name).lineItems;
        const payroll = lines("Payroll build");
        const product = payroll.slice(0, -1).reduce((acc: number, l: any) => acc * l.data.actual, 1);
        expect(product).toBe(payroll[payroll.length - 1].data.actual);
        const plant = lines("Plant state").find((l: any) => l.data.name === "Action").data;
        expect(plant.plan).toBe(1);
        expect(plant.delta).toBe(plant.actual - 1);
    });

    it("returns 0 rather than NaN for sales volume at a zero unit price", async () => {
        const sc = simConfig(false);
        (sc.orgConfig as any).reporting.unitPrice = 0;
        const result = await lastValueFrom(C1.run$(sc, RandomStreamFactory.seeded(11, 1), new Logger(), "test"));
        const kpi: any = C1.getKPIFactory(KPIFactoryIndex.PLAN_VS_ACTUALS).generate({ ...result, simConfig: sc } as any);
        const all = kpi.data.proFormas.flatMap((p: any) => p.lineItems.map((l: any) => l.data));
        expect(all.some((d: any) => d && Number.isNaN(d.actual))).toBe(false);
    });

    it("does not change the input simConfig while running", async () => {
        const sc = simConfig(false);
        const before = JSON.stringify(sc);
        await lastValueFrom(C1.run$(sc, RandomStreamFactory.seeded(11, 1), new Logger(), "test"));
        expect(JSON.stringify(sc)).toBe(before);
    });
});

describe("C1 seeded configurator (common random numbers)", () => {
    const configurator = C1.getConfigurator(C1ConfiguratorNames.BASE);
    const params = (data: any) => ({
        modelName: "C1",
        configuratorName: C1ConfiguratorNames.BASE,
        multipleOrgConfigs: true,
        data: { ...c1DefaultConfiguratorParamData(), spans: 2, layers: 2, ...data }
    });

    it("reproduces an org config from its seed", () => {
        expect(configurator.generate(params({}), 42).agentSet).toEqual(configurator.generate(params({}), 42).agentSet);
        expect(configurator.generate(params({}), 42).agentSet).not.toEqual(configurator.generate(params({}), 43).agentSet);
    });

    it("shares the random draws between neighbouring optimiser points", () => {
        // a gain perturbation only rescales the same draws
        const a = configurator.generate(params({ gains: { influence: 1e-5, judgment: 1e-5, incentive: 1e-5 } }), 7);
        const b = configurator.generate(params({ gains: { influence: 1e-5, judgment: 2e-5, incentive: 1e-5 } }), 7);
        const ja = a.agentSet.judgmentTensor.flat(3);
        const jb = b.agentSet.judgmentTensor.flat(3);
        jb.forEach((v: number, i: number) => expect(v).toBeCloseTo(2 * ja[i], 15));
        expect(b.agentSet.incentiveTensor).toEqual(a.agentSet.incentiveTensor);
    });
});

describe("C1 matrices fixed to one org config (matrixSeed)", () => {
    const configurator = C1.getConfigurator(C1ConfiguratorNames.BASE);
    const data = (extra: any) => ({
        ...c1DefaultConfiguratorParamData(),
        spans: 3,
        layers: 2,
        matrixInit: { influence: "hybrid", judgment: "random", incentive: "hybrid" },
        ...extra
    });
    const params = (extra: any) => ({ modelName: "C1", configuratorName: C1ConfiguratorNames.BASE, multipleOrgConfigs: false, data: data(extra) });
    const gains = (influence: number, judgment: number, incentive: number) => ({ gains: { influence, judgment, incentive } });

    it("uses the matrixSeed instead of the replicate seed, so every replicate gets the pinned org's draws", () => {
        const pinned = configurator.generate(params({ ...gains(2e-5, 3e-5, 1e-5), matrixSeed: 4242 }), 99).agentSet;
        const source = configurator.generate(params(gains(2e-5, 3e-5, 1e-5)), 4242).agentSet;
        expect(pinned).toEqual(source);
        expect(configurator.generate(params({ ...gains(2e-5, 3e-5, 1e-5), matrixSeed: 4242 }), 1).agentSet).toEqual(source);
    });

    it("scales each matrix by its gain and nothing else, including through zero", () => {
        const base = configurator.generate(params({ ...gains(2e-5, 3e-5, 1e-5), matrixSeed: 7 })).agentSet;
        const scaled = configurator.generate(params({ ...gains(4e-5, 6e-6, 3e-4), matrixSeed: 7 })).agentSet;
        const close = (a: number[], b: number[], k: number) => a.forEach((v, i) => expect(b[i]).toBeCloseTo(k * v, 15));
        close(base.influenceTensor.flat(3), scaled.influenceTensor.flat(3), 2);
        close(base.judgmentTensor.flat(3), scaled.judgmentTensor.flat(3), 0.2);
        close(base.incentiveTensor.flat(3), scaled.incentiveTensor.flat(3), 30);
        expect(scaled.priorityTensor).toEqual(base.priorityTensor);
        const zero = configurator.generate(params({ ...gains(2e-5, 0, 1e-5), matrixSeed: 7 })).agentSet;
        expect(zero.judgmentTensor.flat(3).every((v: number) => v === 0)).toBe(true);
        expect(zero.influenceTensor).toEqual(base.influenceTensor); // the judgment draws are still taken in turn
        expect(zero.incentiveTensor).toEqual(base.incentiveTensor);
    });

    it("rejects a non-integer matrixSeed", () => {
        expect(() => configurator.generate(params({ matrixSeed: 1.5 }))).toThrow(/drawSeed must be an integer/);
    });

    const pinnedParameters = (seed: number, extraSpace: any[] = []): GradientAscentParameters =>
        ({
            iterations: { learningRate: 0.001, tolerance: 0.001, max: 10, maxStepFraction: 0.05 },
            init: { type: "defined", config: data({ ...gains(3e-5, 3e-5, 1e-5), matrixSeed: seed }) },
            parameterSpace: [
                { id: "spans", domain: { type: DomainTypes.DISCRETE, optimise: false, default: 3 } },
                { id: "layers", domain: { type: DomainTypes.DISCRETE, optimise: false, default: 2 } },
                { id: "gains.influence", domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 3e-6, max: 1e-4, derivativeStepSize: 3e-6 } },
                { id: "gains.judgment", domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 0, max: 1e-4, derivativeStepSize: 3e-6 } },
                { id: "gains.incentive", domain: { type: DomainTypes.CONTINUOUS, optimise: true, min: 1e-6, max: 1e-3, derivativeStepSize: 1e-6 } },
                ...extraSpace
            ]
        }) as unknown as GradientAscentParameters;

    it("gives every design point one org config and the fixed matrixSeed", () => {
        const state = optimiser.initialise(pinnedParameters(1234), simSet);
        expect(state.optimiserData.dataPoints.length).toBeGreaterThan(1);
        for (const dp of state.optimiserData.dataPoints) {
            expect(dp.data.inputs.multipleOrgConfigs).toBe(false);
            expect(dp.data.inputs.data.matrixSeed).toBe(1234);
        }
        // ±δ on each gain: only the perturbed gain differs from x
        const x = state.optimiserData.dataPoints.find((dp: any) => dp.id === "x");
        const judgment = state.optimiserData.dataPoints.filter((dp: any) => dp.id === "gains.judgment");
        expect(judgment.length).toBe(2);
        for (const dp of judgment) {
            expect({ ...dp.data.inputs.data, gains: { ...dp.data.inputs.data.gains, judgment: 0 } }).toEqual({ ...x.data.inputs.data, gains: { ...x.data.inputs.data.gains, judgment: 0 } });
        }
        // a different pinned org is a different design point
        const other = optimiser.initialise(pinnedParameters(1235), simSet).optimiserData.dataPoints.find((dp: any) => dp.id === "x");
        expect(other.data.inputs.hash).not.toBe(x.data.inputs.hash);
        // without a matrixSeed random judgment still needs several org configs
        const free = pinnedParameters(1);
        delete (free.init as any).config.matrixSeed;
        expect(optimiser.initialise(free, simSet).optimiserData.dataPoints[0].data.inputs.multipleOrgConfigs).toBe(true);
    });

    it("allows only the gains to be optimised when the matrices are fixed", () => {
        expect(optimiser.validateParameters(pinnedParameters(5))).toEqual([]);
        const withLayers = pinnedParameters(5);
        withLayers.parameterSpace[1] = { id: "layers", domain: { type: DomainTypes.DISCRETE, optimise: true, min: 1, max: 3, derivativeStepSize: 1 } } as any;
        expect(optimiser.validateParameters(withLayers).join(" ")).toMatch(/only gains.influence, gains.judgment, gains.incentive can be optimised; also optimised: layers/);
        const fractional = pinnedParameters(5);
        (fractional.init as any).config.matrixSeed = 0.5;
        expect(optimiser.validateParameters(fractional).join(" ")).toMatch(/drawSeed: must be an integer/);
        const optimisedSeed = pinnedParameters(5, [{ id: "matrixSeed", domain: { type: DomainTypes.DISCRETE, optimise: true, min: 1, max: 9, derivativeStepSize: 1 } }]);
        expect(optimiser.validateParameters(optimisedSeed).join(" ")).toMatch(/matrixSeed: cannot be optimised/);
    });
});

describe("C1 on the model-neutral pipeline (presentation, configurator hooks, paired experiment)", () => {
    const configurator = C1.getConfigurator(C1ConfiguratorNames.BASE);

    it("exposes its presentation through the model, with the board control step intervention", () => {
        expect((C1 as any).presentation.modelName).toBe("C1");
        expect((C1 as any).presentation.interventions.map((i: any) => i.id)).toEqual(["board.controlStep"]);
        expect((C1 as any).presentation.parameters.find((p: any) => p.id === "gains.judgment").range.min).toBe(0);
    });

    it("provides defaults, random-draw detection, draw seeds and the rescaling parameters", () => {
        expect(configurator.defaults()).toEqual(c1DefaultConfiguratorParamData());
        const data: any = { ...c1DefaultConfiguratorParamData(), matrixInit: { influence: "purposeful", judgment: "random", incentive: "purposeful" } };
        expect(configurator.drawsRandomly(data)).toBe(true);
        expect(configurator.drawsRandomly({ ...data, matrixInit: { influence: "purposeful", judgment: "purposeful", incentive: "purposeful" } })).toBe(false);
        expect(configurator.drawsRandomly({ ...data, drawSeed: 5 })).toBe(false);
        expect(configurator.supportsDrawSeed).toBe(true);
        expect(configurator.rescalingParameters).toEqual(["gains.influence", "gains.judgment", "gains.incentive"]);
        const params = (d: any) => ({ modelName: "C1", configuratorName: C1ConfiguratorNames.BASE, multipleOrgConfigs: false, data: { ...data, spans: 2, layers: 2, ...d } });
        // drawSeed and the earlier matrixSeed give the same draws
        expect(configurator.generate(params({ drawSeed: 99 }), 1).agentSet).toEqual(configurator.generate(params({ matrixSeed: 99 }), 2).agentSet);
    });

    it("runs the control step as a generic paired experiment, with the same arms as the legacy control experiment", () => {
        const generic: any = C1.getOptimiser("PairedExperimentOptimiser");
        const legacy: any = C1.getOptimiser("C1ControlExperimentOptimiser");
        const config = { spans: 2, layers: 2 };
        const a = generic.initialise({ config, orgConfigs: 10, intervention: "board.controlStep" }, simSet);
        const b = legacy.initialise({ config, orgConfigs: 10 }, simSet);
        expect(a.optimiserData.dataPoints.map((p: any) => p.data.inputs.hash)).toEqual(b.optimiserData.dataPoints.map((p: any) => p.data.inputs.hash));
        expect(a.optimiserData.dataPoints[1].data.inputs.data.board.controlStep).toBe(true);
        expect(a.optimiserData.dataPoints[0].data.inputs.data.board.controlStep).toBe(false);
        expect(a.optimiserData.intervention).toEqual({ id: "board.controlStep", label: "Board control step" });
        expect(generic.validateParameters({ config, orgConfigs: 10, intervention: "nope" }).join(" ")).toContain("intervention");
    });
});

describe("C1 control step metrics", () => {
    const run = async (controlStep: boolean, gains: any) => {
        const configurator = C1.getConfigurator(C1ConfiguratorNames.BASE);
        const orgConfig = configurator.generate(
            { modelName: "C1", configuratorName: C1ConfiguratorNames.BASE, multipleOrgConfigs: true, data: { ...c1DefaultConfiguratorParamData(), spans: 2, layers: 2, gains, matrixInit: { influence: "purposeful", judgment: "random", incentive: "purposeful" }, board: { controlStep } } } as any,
            11
        );
        return lastValueFrom(C1.run$({ days: 20, randomStreamType: "random", orgConfig } as any, RandomStreamFactory.seeded(11, 1, 1), new Logger(), "test"));
    };

    it("reports compliance, recovery and time to recover with the control step, consistent with revenue", async () => {
        const r = await run(true, { influence: 5e-5, judgment: 5e-6, incentive: 1e-4 });
        const m = r.metrics as any;
        expect(Object.keys(m).sort()).toEqual([...AGENT_METRICS, "compliance", "reachedRecovery", "recovered", "recovery", "recoveryTime"].sort());
        expect(m.recovered).toBe(m.recovery >= 0.5 ? 1 : 0);
        expect(m.reachedRecovery).toBe(m.recoveryTime < 1 ? 1 : 0);
        expect(m.compliance).toBeGreaterThan(0.95); // agents start in Action and take a few ticks to go idle
        expect(m.recovery).toBeGreaterThan(0.5); // a short run: the recovery delay is a larger share of the second half
        expect(m.recoveryTime).toBeLessThan(0.5);
        // recovery x the most possible after the step = the revenue earned after it (compliance ~1: nearly all of it)
        const ticks = (20 * 8 * 3600) / 300;
        const after = ticks - Math.ceil(ticks / 2);
        expect(r.reporting[C1ReportingVariablesIndex.REVENUE]).toBeGreaterThanOrEqual(m.recovery * 3 * after - 3 * (1 - m.compliance) * (ticks - after) - 1e-6);
    });

    it("reports only the agent-level metrics without the control step", async () => {
        const m = (await run(false, { influence: 5e-5, judgment: 5e-6, incentive: 1e-4 })).metrics as any;
        expect(Object.keys(m).sort()).toEqual([...AGENT_METRICS].sort());
        // the plan never goes idle: agents stay in Action
        expect(m.actionShare).toBeGreaterThan(0.5);
        expect(m.stuckShare).toBe(0);
        expect(m.returnedShare).toBe(1);
        expect(m.returnTime).toBe(0);
    });

    it("reports agents idle at the switch and returning after it with the control step", async () => {
        const m = (await run(true, { influence: 5e-5, judgment: 5e-6, incentive: 1e-4 })).metrics as any;
        expect(m.idleDepth).toBeGreaterThan(0); // P(Self) > 50% on average at the switch
        expect(m.returnedShare).toBeGreaterThan(0);
        expect(m.returnTime).toBeGreaterThan(0);
        expect(m.returnTime).toBeLessThan(1);
        for (const k of ["dispersionAtSwitch", "dispersionDayAfter", "dispersionEnd"]) expect(m[k]).toBeGreaterThanOrEqual(0);
        for (const k of ["actionShare", "stuckShare", "returnedShare"]) {
            expect(m[k]).toBeGreaterThanOrEqual(0);
            expect(m[k]).toBeLessThanOrEqual(1);
        }
    });

    it("declares its metrics in the presentation", () => {
        expect(((C1 as any).presentation.metrics as any[]).map((m) => m.id).sort()).toEqual(
            [...AGENT_METRICS, "compliance", "reachedRecovery", "recovered", "recovery", "recoveryTime"].sort()
        );
    });
});

describe("C1 agent-level response (deterministic organisation)", () => {
    // 4 agents; the priority tensor is set by hand so every value can be checked
    const org = (): C1Organisation => {
        const configurator = C1.getConfigurator(C1ConfiguratorNames.BASE);
        const orgConfig = configurator.generate(
            { modelName: "C1", configuratorName: C1ConfiguratorNames.BASE, multipleOrgConfigs: true, data: { ...c1DefaultConfiguratorParamData(), spans: 1, layers: 4, gains: { influence: 0, judgment: 0, incentive: 0 }, board: { controlStep: true } } } as any,
            3
        );
        return new C1Organisation({ days: 2, randomStreamType: "random", orgConfig } as any, RandomStreamFactory.seeded(3, 1, 1), new Logger());
    };
    // row [Action -> Action, Action -> Self], [Self -> Action, Self -> Self]: P(Action) = up / (up + down)
    const setP = (o: C1Organisation, pAction: number[]) => {
        const p = o.getAgents().getTensors().priorityTensor;
        pAction.forEach((pa, i) => {
            const up = 0.1;
            const down = (up * (1 - pa)) / pa;
            p[i][0] = [1 - down, down];
            p[i][1] = [up, 1 - up];
        });
    };

    it("computes P(Action) as the stationary share of each agent's two-state chain", () => {
        const o = org();
        expect(o.getAgents().getAgentCount()).toBe(4);
        setP(o, [0.2, 0.5, 0.8, 0.9]);
        o.agentActionProbabilities().forEach((p, i) => expect(p).toBeCloseTo([0.2, 0.5, 0.8, 0.9][i], 12));
    });

    it("snapshots the switch, the day after and the end, and records each agent's return", () => {
        const o = org();
        const ticks = o.totalClockTicks; // 192: the switch is at tick 96, the day after at 192 (the end)
        const logit = (p: number) => Math.log(p / (1 - p));
        // freeze the agents' parameters so the snapshots are exact
        (o.getAgents() as any).recalculateParams = function () {
            return this;
        };
        let atSwitch: number | undefined;
        for (let t = 0; t < ticks; t++) {
            const tick = o.getClockTick();
            if (tick === 0) setP(o, [0.2, 0.3, 0.6, 0.9]);
            if (atSwitch === undefined && (o.getBoard() as any).stepExecuted) atSwitch = tick - 1;
            if (atSwitch !== undefined && tick === atSwitch + 11) setP(o, [0.2, 0.7, 0.6, 0.9]); // agent 1 returns 10 ticks later
            o.transitionState();
        }
        const r = o.agentResponse()!;
        expect(r).toBeDefined();
        const at = [0.2, 0.3, 0.6, 0.9].map(logit);
        const end = [0.2, 0.7, 0.6, 0.9];
        const sd = (v: number[]) => {
            const m = v.reduce((a, b) => a + b, 0) / v.length;
            return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
        };
        expect(r.dispersionAtSwitch).toBeCloseTo(sd(at), 10);
        expect(r.dispersionEnd).toBeCloseTo(sd(end.map(logit)), 10);
        expect(r.dispersionDayAfter).toBeCloseTo(sd(end.map(logit)), 10);
        expect(r.idleDepth).toBeCloseTo(-at.reduce((a, b) => a + b, 0) / 4, 10);
        expect(r.actionShare).toBeCloseTo(0.6, 10);
        expect(r.stuckShare).toBe(0.25);
        expect(r.returnedShare).toBe(0.75);
        // returns at 0, 0 and 11 ticks after the switch: median 0
        expect(r.returnTime).toBe(0);
    });

    it("has no agent response before the switch", () => {
        const o = org();
        o.transitionState();
        expect(o.agentResponse()).toBeUndefined();
    });
});

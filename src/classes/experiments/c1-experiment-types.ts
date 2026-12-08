import {
    ExperimentCategory,
    ExperimentExpansion,
    ExperimentType,
    GridAxis,
    GridBlock,
    Model,
    SimSetDTO,
    expandGrid,
    gridProblems,
    pairedProblems,
    pairedSimSet,
    PairedExperimentOptimiser
} from "aethon-arion-pipeline";
import { c1DefaultConfiguratorParamData } from "../../constants/c1.defaults.constants";

/** Most agents a C1 experiment organisation may have (database growth and run time; assessment of 2026-11-30). */
export const C1_MAX_AGENTS = 160;
/** Node CPU seconds per run per agent squared (2.3 s at 40 agents, SimSet 7). */
export const C1_RUN_SECONDS_PER_AGENT_SQUARED = 2.3 / 1600;
/** Stored bytes of one org config per agent squared (the influence tensor holds every pair; SimSets 5 and 7). */
export const C1_ORG_CONFIG_BYTES_PER_AGENT_SQUARED = 28;

/** Agents of a C1 organisation: (S^L - 1) / (S - 1), or L for a span of 1 (both graph types). */
export function c1AgentCount(spans: number, layers: number): number {
    return spans === 1 ? layers : (Math.pow(spans, layers) - 1) / (spans - 1);
}

const JUDGMENT_RATIO_LABEL = "Judgment ÷ incentive";
const judgmentRatioAxis = (values: number[]): GridAxis => ({ kind: "ratio", id: "gains.judgment", over: "gains.incentive", values, label: JUDGMENT_RATIO_LABEL });

const isPositiveIntegers = (values: any) => Array.isArray(values) && values.length > 0 && values.every((v) => Number.isInteger(v) && v >= 1);
const isPositiveNumbers = (values: any) => Array.isArray(values) && values.length > 0 && values.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0);
const isNonNegativeNumbers = (values: any) => Array.isArray(values) && values.length > 0 && values.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);

// -- structure sweep -----------------------------------------------------------------------------------------------

export interface C1StructureSweepParameters {
    /** The gradient ascent every combination runs; its spans and layers are replaced. */
    template: SimSetDTO;
    spans: { min: number; max: number };
    layers: { min: number; max: number };
    prefix?: string;
}

const range = (r: { min: number; max: number }) => Array.from({ length: Math.max(0, r.max - r.min + 1) }, (_, i) => r.min + i);

/** One gradient ascent per combination of spans and layers in a range (the earlier "Spans × layers set"). */
export class C1StructureSweepExperimentType extends ExperimentType<C1StructureSweepParameters> {
    readonly id: string = "c1-structure-sweep";
    readonly label: string = "Structure sweep";
    readonly description: string = "One gradient ascent per combination of spans and layers in a range, every other setting shared.";
    readonly category: ExperimentCategory = "sweep";

    paramProblems(model: Model, params: C1StructureSweepParameters): string[] {
        const problems: string[] = [];
        if (!params?.template) return ["No template SimSet"];
        for (const [name, r] of [["Spans", params.spans], ["Layers", params.layers]] as [string, { min: number; max: number }][]) {
            if (!r || !Number.isInteger(r.min) || !Number.isInteger(r.max) || r.min < 1 || r.max < r.min) problems.push(`${name}: a range of whole numbers from at least 1, minimum ≤ maximum`);
        }
        return problems;
    }

    expand(model: Model, params: C1StructureSweepParameters): ExperimentExpansion {
        const blocks: GridBlock[] = [{ axes: [{ id: "spans", values: range(params.spans), label: "Span" }, { id: "layers", values: range(params.layers), label: "Layers" }] }];
        return expandGrid(model, params.template, blocks, params.prefix);
    }

    defaultName(params: C1StructureSweepParameters): string {
        return `${params?.prefix?.trim() ? params.prefix.trim() + " · " : ""}Spans ${params?.spans?.min}–${params?.spans?.max} × layers ${params?.layers?.min}–${params?.layers?.max}`;
    }
}

// -- controllability studies (paired experiments over a grid) ------------------------------------------------------

/** Settings every controllability study shares: the base organisation and the paired experiment around it. */
export interface C1StudyBase {
    /** Configurator settings of the base organisation (partial: the configurator's defaults fill the rest). */
    base: any;
    days: number;
    orgConfigs: number;
    /** The model's intervention (default: the board control step). */
    intervention?: string;
    prefix?: string;
}

/** The base organisation of the controllability studies run so far: purposeful influence and incentive, random judgment, top-down. */
export function c1StudyBaseConfig(): any {
    const data: any = c1DefaultConfiguratorParamData();
    data.graph = "top-down";
    data.matrixInit = { influence: "purposeful", judgment: "random", incentive: "purposeful" };
    data.influenceNormalisation = "edge";
    data.influenceSigns = "attractive";
    data.board = { controlStep: false };
    return data;
}

function studyDefaults(): C1StudyBase {
    return { base: c1StudyBaseConfig(), days: 100, orgConfigs: 50, intervention: "board.controlStep" };
}

/** A C1 study: paired experiments (control and intervention arms) over a grid of the base organisation's settings. */
abstract class C1StudyExperimentType<P extends C1StudyBase> extends ExperimentType<P> {
    readonly category: ExperimentCategory = "study";

    appliesTo(model: Model): boolean {
        return (model.presentation?.interventions ?? []).length > 0 && model.optimisers.some((o) => o instanceof PairedExperimentOptimiser);
    }

    abstract blocks(params: P): GridBlock[];
    abstract levelProblems(params: P): string[];
    abstract defaults(): P;

    paramProblems(model: Model, params: P): string[] {
        const problems = pairedProblems({ config: params?.base, orgConfigs: params?.orgConfigs, days: params?.days, intervention: params?.intervention });
        problems.push(...this.levelProblems(params));
        if (problems.length === 0) problems.push(...gridProblems(this.blocks(params)));
        return problems;
    }

    expand(model: Model, params: P): ExperimentExpansion {
        const template = pairedSimSet(model, {
            config: params.base,
            orgConfigs: params.orgConfigs,
            intervention: params.intervention ?? "board.controlStep",
            days: params.days,
            description: this.label
        });
        return expandGrid(model, template, this.blocks(params), params.prefix ?? this.label);
    }
}

/** E1: size at fixed gains, in a deep and a wide family of structures, for each gain ratio and influence variant. */
export interface C1FrontierParameters extends C1StudyBase {
    /** Judgment gain ÷ incentive gain. */
    ratios: number[];
    incentive: number;
    influence: number;
    /** Deep family: this span, these layers. */
    deep: { spans: number; layers: number[] };
    /** Wide family: these spans, this many layers. */
    wide: { layers: number; spans: number[] };
    /** Influence variants: edge or degree normalisation at `influence`, or none (influence 0, the independent-agent baseline). */
    variants: ("edge" | "degree" | "none")[];
}

const VARIANT_LABEL: { [v: string]: string } = { edge: "Influence per edge", degree: "Influence per agent", none: "No influence" };

export class C1FrontierExperimentType extends C1StudyExperimentType<C1FrontierParameters> {
    readonly id: string = "c1-frontier";
    readonly label: string = "Controllability frontier (E1)";
    readonly description: string =
        "Size at fixed gains: paired control-step experiments over a deep and a wide family of structures, for each judgment ÷ incentive ratio and influence variant, to find the size N* above which organisations stop recovering.";

    defaults(): C1FrontierParameters {
        return { ...studyDefaults(), ratios: [0.3, 1, 2, 3.6], incentive: 2e-5, influence: 4e-5, deep: { spans: 2, layers: [2, 3, 4, 5, 6, 7] }, wide: { layers: 3, spans: [2, 3, 4, 5, 6] }, variants: ["edge", "degree", "none"] };
    }

    levelProblems(p: C1FrontierParameters): string[] {
        const problems: string[] = [];
        if (!isPositiveNumbers(p?.ratios)) problems.push("Ratios: positive numbers");
        if (!(p?.incentive > 0)) problems.push("Incentive gain: a positive number");
        if (!(p?.influence >= 0)) problems.push("Influence gain: zero or more");
        if (!Number.isInteger(p?.deep?.spans) || p.deep.spans < 1 || !isPositiveIntegers(p?.deep?.layers)) problems.push("Deep family: a span and whole numbers of layers");
        if (!Number.isInteger(p?.wide?.layers) || p.wide.layers < 1 || !isPositiveIntegers(p?.wide?.spans)) problems.push("Wide family: a number of layers and whole numbers of spans");
        if (!Array.isArray(p?.variants) || p.variants.length === 0 || p.variants.some((v) => !(v in VARIANT_LABEL))) problems.push("Influence variants: one or more of edge, degree, none");
        return problems;
    }

    blocks(p: C1FrontierParameters): GridBlock[] {
        const blocks: GridBlock[] = [];
        for (const variant of p.variants) {
            const influence = {
                "gains.incentive": p.incentive,
                "gains.influence": variant === "none" ? 0 : p.influence,
                influenceNormalisation: variant === "degree" ? "degree" : "edge"
            };
            blocks.push({
                label: `Deep (span ${p.deep.spans}) · ${VARIANT_LABEL[variant]}`,
                fixed: { spans: p.deep.spans, ...influence },
                axes: [{ id: "layers", values: p.deep.layers, label: "Layers" }, judgmentRatioAxis(p.ratios)]
            });
            blocks.push({
                label: `Wide (${p.wide.layers} layers) · ${VARIANT_LABEL[variant]}`,
                fixed: { layers: p.wide.layers, ...influence },
                axes: [{ id: "spans", values: p.wide.spans, label: "Span" }, judgmentRatioAxis(p.ratios)]
            });
        }
        return blocks;
    }
}

/** E2: the judgment ÷ incentive ratio at which recovery collapses, at several absolute incentive levels and structures. */
export interface C1ThresholdParameters extends C1StudyBase {
    ratios: number[];
    incentives: number[];
    structures: { spans: number; layers: number }[];
}

export class C1ThresholdExperimentType extends C1StudyExperimentType<C1ThresholdParameters> {
    readonly id: string = "c1-threshold";
    readonly label: string = "Controllability threshold (E2)";
    readonly description: string =
        "Paired control-step experiments over a fine range of judgment ÷ incentive ratios, at several absolute incentive levels, to locate the ratio at which recovery collapses and its steepness.";

    defaults(): C1ThresholdParameters {
        return {
            ...studyDefaults(),
            ratios: [0.2, 0.28, 0.39, 0.54, 0.75, 1.05, 1.46, 2, 2.9, 4],
            incentives: [1e-5, 3e-5, 1e-4],
            structures: [{ spans: 2, layers: 3 }, { spans: 4, layers: 3 }]
        };
    }

    levelProblems(p: C1ThresholdParameters): string[] {
        const problems: string[] = [];
        if (!isPositiveNumbers(p?.ratios)) problems.push("Ratios: positive numbers");
        if (!isPositiveNumbers(p?.incentives)) problems.push("Incentive gains: positive numbers");
        if (!Array.isArray(p?.structures) || p.structures.length === 0 || p.structures.some((s) => !Number.isInteger(s?.spans) || !Number.isInteger(s?.layers) || s.spans < 1 || s.layers < 1)) problems.push("Structures: spans and layers, whole numbers");
        return problems;
    }

    blocks(p: C1ThresholdParameters): GridBlock[] {
        return p.structures.map((s) => ({
            label: `Span ${s.spans} · Layers ${s.layers}`,
            fixed: { spans: s.spans, layers: s.layers },
            axes: [{ id: "gains.incentive", values: p.incentives, label: "Incentive" }, judgmentRatioAxis(p.ratios)]
        }));
    }
}

/** E3: influence's effect: gain, normalisation and graph (block A); repulsion and matrix type (block B). */
export interface C1InfluenceParameters extends C1StudyBase {
    structures: { spans: number; layers: number }[];
    incentive: number;
    /** Block A ratios (either side of the threshold). */
    ratios: number[];
    influences: number[];
    normalisations: ("edge" | "degree")[];
    graphs: ("top-down" | "teams")[];
    /** Block B: repulsive share x influence matrix type, at one ratio and influence gain. */
    repulsion: { ratio: number; influence: number; fractions: number[]; matrices: ("purposeful" | "random")[] } | null;
}

export class C1InfluenceExperimentType extends C1StudyExperimentType<C1InfluenceParameters> {
    readonly id: string = "c1-influence";
    readonly label: string = "Influence study (E3)";
    readonly description: string =
        "Paired control-step experiments varying influence: its gain (including none), normalisation per edge or per agent, and lateral team links (block A), and the share of repelling relationships with purposeful or random influence (block B).";

    defaults(): C1InfluenceParameters {
        return {
            ...studyDefaults(),
            structures: [{ spans: 2, layers: 3 }, { spans: 4, layers: 3 }],
            incentive: 2e-5,
            ratios: [0.5, 3],
            influences: [0, 1.2e-5, 4e-5, 1.2e-4],
            normalisations: ["edge", "degree"],
            graphs: ["top-down", "teams"],
            repulsion: { ratio: 3, influence: 4e-5, fractions: [0, 0.2, 0.5], matrices: ["purposeful", "random"] }
        };
    }

    levelProblems(p: C1InfluenceParameters): string[] {
        const problems: string[] = [];
        if (!Array.isArray(p?.structures) || p.structures.length === 0 || p.structures.some((s) => !Number.isInteger(s?.spans) || !Number.isInteger(s?.layers) || s.spans < 1 || s.layers < 1)) problems.push("Structures: spans and layers, whole numbers");
        if (!(p?.incentive > 0)) problems.push("Incentive gain: a positive number");
        if (!isPositiveNumbers(p?.ratios)) problems.push("Ratios: positive numbers");
        if (!isNonNegativeNumbers(p?.influences)) problems.push("Influence gains: zero or more");
        if (!Array.isArray(p?.normalisations) || p.normalisations.length === 0 || p.normalisations.some((n) => n !== "edge" && n !== "degree")) problems.push("Normalisations: edge and/or degree");
        if (!Array.isArray(p?.graphs) || p.graphs.length === 0 || p.graphs.some((g) => g !== "top-down" && g !== "teams")) problems.push("Graphs: top-down and/or teams");
        if (p?.repulsion) {
            const r = p.repulsion;
            if (!(r.ratio > 0) || !(r.influence >= 0)) problems.push("Repulsion block: a positive ratio and an influence gain of zero or more");
            if (!Array.isArray(r.fractions) || r.fractions.length === 0 || r.fractions.some((f) => !(f >= 0 && f <= 1))) problems.push("Repulsion block: shares from 0 to 1");
            if (!Array.isArray(r.matrices) || r.matrices.length === 0 || r.matrices.some((m) => m !== "purposeful" && m !== "random")) problems.push("Repulsion block: purposeful and/or random influence");
        }
        return problems;
    }

    blocks(p: C1InfluenceParameters): GridBlock[] {
        const blocks: GridBlock[] = [];
        for (const s of p.structures) {
            blocks.push({
                label: `A · Span ${s.spans} · Layers ${s.layers}`,
                fixed: { spans: s.spans, layers: s.layers, "gains.incentive": p.incentive },
                axes: [
                    judgmentRatioAxis(p.ratios),
                    { id: "gains.influence", values: p.influences, label: "Influence" },
                    { id: "influenceNormalisation", values: p.normalisations, label: "Normalisation" },
                    { id: "graph", values: p.graphs, label: "Graph" }
                ]
            });
        }
        if (p.repulsion) {
            for (const s of p.structures) {
                blocks.push({
                    label: `B · Span ${s.spans} · Layers ${s.layers}`,
                    fixed: { spans: s.spans, layers: s.layers, "gains.incentive": p.incentive, "gains.influence": p.repulsion.influence },
                    axes: [
                        judgmentRatioAxis([p.repulsion.ratio]),
                        { id: "repulsiveFraction", values: p.repulsion.fractions, label: "Repulsive share" },
                        { id: "matrixInit.influence", values: p.repulsion.matrices, label: "Influence matrix" }
                    ]
                });
            }
        }
        return blocks;
    }
}

/** C1's own experiment types, registered on the model. */
export function c1ExperimentTypes(): ExperimentType[] {
    return [new C1StructureSweepExperimentType(), new C1FrontierExperimentType(), new C1ThresholdExperimentType(), new C1InfluenceExperimentType()];
}

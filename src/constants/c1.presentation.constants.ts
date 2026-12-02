import { ModelPresentation } from "aethon-arion-pipeline";

/**
 * How C1's configurator parameters and performance are shown in the analyst's summary views (labels, units,
 * formats, grouping). Every id of the C1 parameter space has an entry.
 */
export const C1Presentation: ModelPresentation = {
    modelName: "C1",
    performanceLabel: "Revenue",
    parameters: [
        { id: "spans", label: "Span of control", description: "Direct reports per manager", format: "integer", group: "Structure" },
        { id: "layers", label: "Layers", description: "Levels of the org chart", format: "integer", group: "Structure" },
        {
            id: "graph",
            label: "Org graph",
            format: "text",
            group: "Structure",
            values: { "top-down": "Top-down tree", teams: "Interconnected teams" }
        },
        { id: "gains.influence", label: "Influence gain", description: "Strength of peer influence", unit: "per s", format: "scientific", group: "Gains" },
        { id: "gains.judgment", label: "Judgment gain", description: "Strength of an agent's own judgment", unit: "per s", format: "scientific", group: "Gains" },
        { id: "gains.incentive", label: "Incentive gain", description: "Strength of the response to incentives", unit: "per s", format: "scientific", group: "Gains" },
        {
            id: "matrixInit.influence",
            label: "Influence initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        {
            id: "matrixInit.judgment",
            label: "Judgment initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        {
            id: "matrixInit.incentive",
            label: "Incentive initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        { id: "hybridNoise", label: "Hybrid noise", description: "Noise added to a hybrid kernel, as a share of the gain", format: "percent", group: "Initialisation" },
        {
            id: "influenceNormalisation",
            label: "Influence normalisation",
            format: "text",
            group: "Initialisation",
            values: { edge: "Per connection", degree: "Per agent" }
        },
        {
            id: "influenceSigns",
            label: "Influence signs",
            format: "text",
            group: "Initialisation",
            values: { attractive: "Attractive only", uniform: "Attractive and repulsive" }
        },
        { id: "repulsiveFraction", label: "Repulsive share", description: "Share of influence edges that repel", format: "percent", group: "Initialisation" },
        { id: "actionStateProbability", label: "Action state probability", format: "percent", group: "Behaviour" },
        { id: "board.controlStep", label: "Board control step", description: "The board resets targets halfway through", format: "boolean", group: "Board" },
        { id: "reporting.unitPayroll", label: "Unit payroll", format: "decimal", group: "Reporting" },
        { id: "reporting.unitPrice", label: "Unit price", format: "decimal", group: "Reporting" }
    ],
    // revenue is unit price x agents in the action state per tick: at most every agent, every tick (8-hour days)
    performanceCeiling: ({ data, agentCount, days, clockTickSeconds }) => {
        const unitPrice = Number(data?.reporting?.unitPrice ?? 1);
        if (!(agentCount > 0) || !(days > 0) || !(clockTickSeconds > 0)) return null;
        return agentCount * unitPrice * ((days * 8 * 60 * 60) / clockTickSeconds);
    },
    regressors: [
        // agents follow from spans and layers, and the judgment gain from the ratio and the incentive gain: shown on
        // their own, left out of the default multi-variable model
        { id: "agents", label: "Agents", transform: "log10", defaultInModel: false, value: (_data: any, agentCount: number) => agentCount },
        { id: "spans", label: "Span of control", transform: "linear" },
        { id: "layers", label: "Layers", transform: "linear" },
        { id: "gains.influence", label: "Influence gain", transform: "log10" },
        { id: "gains.judgment", label: "Judgment gain", transform: "log10", defaultInModel: false },
        { id: "gains.incentive", label: "Incentive gain", transform: "log10" },
        {
            id: "judgmentIncentiveRatio",
            label: "Judgment ÷ incentive gain",
            description: "How strong an agent's own judgment is against its incentive",
            transform: "log10",
            value: (data: any) => Number(data?.gains?.judgment) / Number(data?.gains?.incentive)
        },
        { id: "actionStateProbability", label: "Action state probability", transform: "linear" },
        { id: "graph", label: "Graph", transform: "categorical" },
        { id: "matrixInit.influence", label: "Influence matrix", transform: "categorical" },
        { id: "matrixInit.judgment", label: "Judgment matrix", transform: "categorical" },
        { id: "matrixInit.incentive", label: "Incentive matrix", transform: "categorical" },
        { id: "board.controlStep", label: "Board control step", transform: "categorical" }
    ]
};
